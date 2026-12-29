package expo.modules.angusmail

import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import jakarta.activation.CommandMap
import jakarta.activation.DataHandler
import jakarta.activation.FileDataSource
import jakarta.activation.MailcapCommandMap
import jakarta.mail.Address
import jakarta.mail.FetchProfile
import jakarta.mail.Flags
import jakarta.mail.Folder
import jakarta.mail.Message
import jakarta.mail.Multipart
import jakarta.mail.Part
import jakarta.mail.Provider
import jakarta.mail.Session
import jakarta.mail.Store
import jakarta.mail.Transport
import jakarta.mail.UIDFolder
import org.eclipse.angus.mail.handlers.message_rfc822
import org.eclipse.angus.mail.handlers.multipart_mixed
import org.eclipse.angus.mail.handlers.text_html
import org.eclipse.angus.mail.handlers.text_plain
import org.eclipse.angus.mail.handlers.text_xml
import org.eclipse.angus.mail.imap.IMAPSSLStore
import org.eclipse.angus.mail.imap.IMAPStore
import org.eclipse.angus.mail.smtp.SMTPSSLTransport
import org.eclipse.angus.mail.smtp.SMTPTransport
import jakarta.mail.event.MessageChangedEvent
import jakarta.mail.event.MessageChangedListener
import jakarta.mail.event.MessageCountAdapter
import jakarta.mail.event.MessageCountEvent
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeBodyPart
import jakarta.mail.internet.MimeMessage
import jakarta.mail.internet.MimeMultipart
import jakarta.mail.internet.MimeUtility
import jakarta.mail.util.ByteArrayDataSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.Date
import java.util.Properties
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min

class AngusMailModule : Module() {
  private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val idleJobs = ConcurrentHashMap<String, Job>()
  private val idleStores = ConcurrentHashMap<String, Store>()

  @Volatile
  private var mailcapInitialized = false

  @Volatile
  private var pendingSharePayload: Map<String, Any?>? = null

  override fun definition() = ModuleDefinition {
    Name("AngusMail")

    Constant("isSupported") { true }
    Constant("engineVersion") { 1 }

    Events(
      "onIdleNewMail",
      "onIdleFlagsChanged",
      "onIdleState",
      "onShareIntentReceived"
    )

    OnNewIntent { intent ->
      ioScope.launch {
        try {
          val parsed = extractShareIntentPayload(intent)
          if (parsed != null) {
            pendingSharePayload = parsed
            sendEvent("onShareIntentReceived", parsed)
          }
        } catch (_: Exception) {}
      }
    }

    AsyncFunction("consumePendingShareIntent") { promise: Promise ->
      launchMailTask(promise) {
        val cached = pendingSharePayload
        if (cached != null) {
          pendingSharePayload = null
          return@launchMailTask cached
        }
        val actIntent = appContext.currentActivity?.intent
        if (actIntent != null) {
          val parsed = extractShareIntentPayload(actIntent)
          if (parsed != null) {
            return@launchMailTask parsed
          }
        }
        null
      }
    }

    OnDestroy {
      stopAllIdleSessions()
      ioScope.cancel()
    }

    AsyncFunction("testConnection") { config: Map<String, Any?>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        val imapResult = withImapStore(config) { store ->
          val inbox = store.getFolder("INBOX")
          var total = 0
          var unread = 0
          if (inbox.exists()) {
            inbox.open(Folder.READ_ONLY)
            try {
              total = inbox.messageCount
              unread = inbox.unreadMessageCount
            } finally {
              safeClose(inbox)
            }
          }
          mapOf("connected" to true, "inboxTotal" to total, "inboxUnread" to unread)
        }

        val testSmtp = config.boolVal("testSmtp", true)
        val smtpConnected = if (testSmtp && config.strVal("smtpHost").isNotBlank()) {
          val session = createSmtpSession(config)
          val transport = openSmtpTransport(session, config)
          try {
            transport.connect(
              config.strVal("smtpHost").trim(),
              config.intVal("smtpPort", 465),
              config.strVal("email").trim(),
              config.strVal("secret")
            )
            true
          } finally {
            try {
              transport.close()
            } catch (_: Exception) {}
          }
        } else {
          false
        }

        mapOf(
          "imap" to imapResult,
          "smtpConnected" to smtpConnected
        )
      }
    }

    AsyncFunction("listFolders") { config: Map<String, Any?>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        withImapStore(config) { store ->
          val root = store.defaultFolder
          val folders = root.list("*")
          val results = mutableListOf<Map<String, Any?>>()
          for (f in folders) {
            val attrs = readFolderAttributes(f)
            val holdsMessages = (f.type and Folder.HOLDS_MESSAGES) != 0
            var total = 0
            var unread = 0
            if (holdsMessages && !attrs.any { it.equals("\\Noselect", ignoreCase = true) }) {
              try {
                total = f.messageCount
                unread = f.unreadMessageCount
              } catch (_: Exception) {}
            }
            results.add(
              mapOf(
                "name" to f.name,
                "fullName" to f.fullName,
                "delimiter" to f.separator.toString(),
                "attributes" to attrs,
                "specialUse" to detectSpecialUse(f.fullName, attrs),
                "holdsMessages" to holdsMessages,
                "totalCount" to total,
                "unreadCount" to unread
              )
            )
          }
          results
        }
      }
    }

    AsyncFunction("fetchFolderState") { config: Map<String, Any?>, folderName: String, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
            mapOf(
              "folderName" to folder.fullName,
              "uidValidity" to (uidFolder?.uidValidity ?: -1L).toDouble(),
              "uidNext" to (uidFolder?.uidNext ?: -1L).toDouble(),
              "messageCount" to folder.messageCount,
              "unreadCount" to folder.unreadMessageCount
            )
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("syncFolderHeaders") { config: Map<String, Any?>, folderName: String, lastUid: Double, limit: Int, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        val safeLimit = max(1, min(limit, 200))
        val sinceUid = lastUid.toLong()

        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("IMAP server does not support UIDFolder for $folderName")

            val totalCount = folder.messageCount
            val uidValidity = uidFolder.uidValidity
            val uidNext = uidFolder.uidNext
            val unreadCount = folder.unreadMessageCount

            if (totalCount <= 0) {
              return@withImapStore mapOf(
                "uidValidity" to uidValidity.toDouble(),
                "uidNext" to uidNext.toDouble(),
                "totalCount" to 0,
                "unreadCount" to 0,
                "messages" to emptyList<Map<String, Any?>>()
              )
            }

            val rawMessages: List<Message> = if (sinceUid > 0L) {
              uidFolder.getMessagesByUID(sinceUid + 1L, UIDFolder.LASTUID)
                .filter { uidFolder.getUID(it) > sinceUid }
                .takeLast(safeLimit)
            } else {
              val start = max(1, totalCount - safeLimit + 1)
              folder.getMessages(start, totalCount).toList()
            }

            if (rawMessages.isEmpty()) {
              return@withImapStore mapOf(
                "uidValidity" to uidValidity.toDouble(),
                "uidNext" to uidNext.toDouble(),
                "totalCount" to totalCount,
                "unreadCount" to unreadCount,
                "messages" to emptyList<Map<String, Any?>>()
              )
            }

            val fp = FetchProfile().apply {
              add(FetchProfile.Item.ENVELOPE)
              add(FetchProfile.Item.FLAGS)
              add(FetchProfile.Item.CONTENT_INFO)
              add(UIDFolder.FetchProfileItem.UID)
              add("Message-ID")
              add("In-Reply-To")
              add("References")
              add("List-Unsubscribe")
              add("List-Unsubscribe-Post")
              add("X-Priority")
            }
            folder.fetch(rawMessages.toTypedArray(), fp)

            val includeSnippet = config.boolVal("fetchSnippet", false)
            val records = rawMessages.reversed().map { msg ->
              val uid = uidFolder.getUID(msg)
              val flags = msg.flags
              val fromList = parseAddresses(msg.from)
              val toList = parseAddresses(msg.getRecipients(Message.RecipientType.TO))
              val ccList = parseAddresses(msg.getRecipients(Message.RecipientType.CC))
              val replyToList = parseAddresses(msg.replyTo)
              val sentMs = (msg.sentDate ?: msg.receivedDate ?: Date()).time.toDouble()
              val receivedMs = (msg.receivedDate ?: msg.sentDate ?: Date()).time.toDouble()
              val contentType = (msg.contentType ?: "text/plain").lowercase()
              val likelyAttachments = contentType.contains("multipart/mixed") || contentType.contains("application/")
              val snippet = if (includeSnippet) extractQuickSnippet(msg) else ""

              mapOf(
                "uid" to uid.toDouble(),
                "messageId" to firstHeader(msg, "Message-ID"),
                "inReplyTo" to firstHeader(msg, "In-Reply-To"),
                "references" to firstHeader(msg, "References"),
                "subject" to safeDecodeText(msg.subject ?: ""),
                "from" to fromList,
                "to" to toList,
                "cc" to ccList,
                "replyTo" to replyToList,
                "sentAt" to sentMs,
                "receivedAt" to receivedMs,
                "size" to msg.size,
                "isSeen" to flags.contains(Flags.Flag.SEEN),
                "isFlagged" to flags.contains(Flags.Flag.FLAGGED),
                "isAnswered" to flags.contains(Flags.Flag.ANSWERED),
                "isDraft" to flags.contains(Flags.Flag.DRAFT),
                "hasAttachments" to likelyAttachments,
                "listUnsubscribe" to firstHeader(msg, "List-Unsubscribe"),
                "listUnsubscribePost" to firstHeader(msg, "List-Unsubscribe-Post"),
                "snippet" to snippet
              )
            }

            mapOf(
              "uidValidity" to uidValidity.toDouble(),
              "uidNext" to uidNext.toDouble(),
              "totalCount" to totalCount,
              "unreadCount" to unreadCount,
              "messages" to records
            )
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("fetchFlagChanges") { config: Map<String, Any?>, folderName: String, uids: List<Double>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        if (uids.isEmpty()) return@launchMailTask emptyList<Map<String, Any?>>()
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable for $folderName")
            val longUids = uids.map { it.toLong() }.toLongArray()
            val msgs = uidFolder.getMessagesByUID(longUids).filterNotNull()
            if (msgs.isNotEmpty()) {
              val fp = FetchProfile().apply {
                add(FetchProfile.Item.FLAGS)
                add(UIDFolder.FetchProfileItem.UID)
              }
              folder.fetch(msgs.toTypedArray(), fp)
            }
            msgs.map { m ->
              val f = m.flags
              mapOf(
                "uid" to uidFolder.getUID(m).toDouble(),
                "isSeen" to f.contains(Flags.Flag.SEEN),
                "isFlagged" to f.contains(Flags.Flag.FLAGGED),
                "isAnswered" to f.contains(Flags.Flag.ANSWERED),
                "isDeleted" to f.contains(Flags.Flag.DELETED)
              )
            }
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("fetchMessageBody") { config: Map<String, Any?>, folderName: String, uid: Double, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msg = uidFolder.getMessageByUID(uid.toLong())
              ?: throw IllegalStateException("Message UID ${uid.toLong()} not found in $folderName")

            val collector = MimeCollector()
            collector.walk(msg)

            val allHeaders = mutableMapOf<String, String>()
            val headerEnum = msg.allHeaders
            while (headerEnum.hasMoreElements()) {
              val h = headerEnum.nextElement()
              val key = h.name ?: continue
              if (!allHeaders.containsKey(key)) {
                allHeaders[key] = safeDecodeText(h.value ?: "")
              }
            }

            val plainText = collector.textPlain.toString().trim()
            val htmlText = collector.textHtml.toString().trim()
            val snippet = buildSnippet(plainText, htmlText)

            mapOf(
              "uid" to uid,
              "subject" to safeDecodeText(msg.subject ?: ""),
              "textPlain" to plainText,
              "textHtml" to htmlText,
              "snippet" to snippet,
              "inlineImages" to collector.inlineImages,
              "attachments" to collector.attachments,
              "headers" to allHeaders
            )
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("fetchMessageBodies") { config: Map<String, Any?>, folderName: String, uids: List<Double>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        if (uids.isEmpty()) return@launchMailTask emptyList<Map<String, Any?>>()
        val safeUids = uids.take(25)
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val longUids = safeUids.map { it.toLong() }.toLongArray()
            val msgs = uidFolder.getMessagesByUID(longUids).filterNotNull()
            val results = mutableListOf<Map<String, Any?>>()
            for (msg in msgs) {
              try {
                val msgUid = uidFolder.getUID(msg).toDouble()
                val collector = MimeCollector()
                collector.walk(msg)

                val allHeaders = mutableMapOf<String, String>()
                val headerEnum = msg.allHeaders
                while (headerEnum.hasMoreElements()) {
                  val h = headerEnum.nextElement()
                  val key = h.name ?: continue
                  if (!allHeaders.containsKey(key)) {
                    allHeaders[key] = safeDecodeText(h.value ?: "")
                  }
                }

                val plainText = collector.textPlain.toString().trim()
                val htmlText = collector.textHtml.toString().trim()
                val snippet = buildSnippet(plainText, htmlText)

                results.add(
                  mapOf(
                    "uid" to msgUid,
                    "subject" to safeDecodeText(msg.subject ?: ""),
                    "textPlain" to plainText,
                    "textHtml" to htmlText,
                    "snippet" to snippet,
                    "inlineImages" to collector.inlineImages,
                    "attachments" to collector.attachments,
                    "headers" to allHeaders
                  )
                )
              } catch (_: Exception) {
                // Skip single corrupted MIME message without failing the whole batch
              }
            }
            results
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("downloadAttachment") { config: Map<String, Any?>, folderName: String, uid: Double, partIndex: Int, destPath: String, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msg = uidFolder.getMessageByUID(uid.toLong())
              ?: throw IllegalStateException("Message UID ${uid.toLong()} not found")

            val targetPart = findLeafPartByIndex(msg, partIndex)
              ?: throw IllegalStateException("Attachment part #$partIndex not found")

            val outFile = File(try { Uri.decode(destPath).removePrefix("file://") } catch (_: Exception) { destPath.removePrefix("file://") })
            outFile.parentFile?.mkdirs()

            var bytesWritten = 0L
            targetPart.inputStream.use { input ->
              FileOutputStream(outFile).use { output ->
                val buffer = ByteArray(16 * 1024)
                while (true) {
                  val read = input.read(buffer)
                  if (read == -1) break
                  output.write(buffer, 0, read)
                  bytesWritten += read
                }
                output.flush()
              }
            }

            mapOf(
              "path" to outFile.absolutePath,
              "size" to bytesWritten.toDouble(),
              "mimeType" to cleanMimeType(targetPart.contentType)
            )
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("fetchRawSource") { config: Map<String, Any?>, folderName: String, uid: Double, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_ONLY)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msg = uidFolder.getMessageByUID(uid.toLong())
              ?: throw IllegalStateException("Message UID ${uid.toLong()} not found")
            val baos = ByteArrayOutputStream()
            msg.writeTo(baos)
            val rawBytes = baos.toByteArray()
            val maxLen = min(rawBytes.size, 512 * 1024)
            String(rawBytes, 0, maxLen, Charsets.UTF_8)
          } finally {
            safeClose(folder)
          }
        }
      }
    }

    AsyncFunction("updateFlags") { config: Map<String, Any?>, folderName: String, uids: List<Double>, flagsMap: Map<String, Any?>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        if (uids.isEmpty()) return@launchMailTask mapOf("updated" to 0)
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_WRITE)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msgs = uidFolder.getMessagesByUID(uids.map { it.toLong() }.toLongArray())
              .filterNotNull()
              .toTypedArray()

            if (msgs.isNotEmpty()) {
              applyFlagChange(folder, msgs, Flags.Flag.SEEN, flagsMap["seen"] as? Boolean)
              applyFlagChange(folder, msgs, Flags.Flag.FLAGGED, flagsMap["flagged"] as? Boolean)
              applyFlagChange(folder, msgs, Flags.Flag.ANSWERED, flagsMap["answered"] as? Boolean)
              applyFlagChange(folder, msgs, Flags.Flag.DRAFT, flagsMap["draft"] as? Boolean)
              applyFlagChange(folder, msgs, Flags.Flag.DELETED, flagsMap["deleted"] as? Boolean)
            }
            mapOf("updated" to msgs.size)
          } finally {
            safeClose(folder, expunge = false)
          }
        }
      }
    }

    AsyncFunction("moveMessages") { config: Map<String, Any?>, fromFolder: String, toFolder: String, uids: List<Double>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        if (uids.isEmpty()) return@launchMailTask mapOf("moved" to 0)
        withImapStore(config) { store ->
          val src = store.getFolder(fromFolder)
          val dst = store.getFolder(toFolder)
          src.open(Folder.READ_WRITE)
          try {
            val uidFolder = src as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msgs = uidFolder.getMessagesByUID(uids.map { it.toLong() }.toLongArray())
              .filterNotNull()
              .toTypedArray()

            if (msgs.isNotEmpty()) {
              val nativeMoved = tryNativeImapMove(src, msgs, dst)
              if (!nativeMoved) {
                src.copyMessages(msgs, dst)
                src.setFlags(msgs, Flags(Flags.Flag.DELETED), true)
                src.expunge()
              }
            }
            mapOf("moved" to msgs.size)
          } finally {
            safeClose(src, expunge = false)
          }
        }
      }
    }

    AsyncFunction("deleteMessages") { config: Map<String, Any?>, folderName: String, uids: List<Double>, expunge: Boolean, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        if (uids.isEmpty()) return@launchMailTask mapOf("deleted" to 0)
        withImapStore(config) { store ->
          val folder = store.getFolder(folderName)
          folder.open(Folder.READ_WRITE)
          try {
            val uidFolder = folder as? UIDFolder
              ?: throw IllegalStateException("UIDFolder unavailable")
            val msgs = uidFolder.getMessagesByUID(uids.map { it.toLong() }.toLongArray())
              .filterNotNull()
              .toTypedArray()
            if (msgs.isNotEmpty()) {
              folder.setFlags(msgs, Flags(Flags.Flag.DELETED), true)
              if (expunge) {
                folder.expunge()
              }
            }
            mapOf("deleted" to msgs.size)
          } finally {
            safeClose(folder, expunge = false)
          }
        }
      }
    }

    AsyncFunction("sendEmail") { config: Map<String, Any?>, payload: Map<String, Any?>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        val session = createSmtpSession(config)
        val mimeMsg = buildMimeMessage(session, config, payload)
        val transport = openSmtpTransport(session, config)
        try {
          transport.connect(
            config.strVal("smtpHost").trim(),
            config.intVal("smtpPort", 465),
            config.strVal("email").trim(),
            config.strVal("secret")
          )
          val recipients = mimeMsg.allRecipients
            ?: throw IllegalArgumentException("At least one recipient (To/Cc/Bcc) is required")
          transport.sendMessage(mimeMsg, recipients)
        } finally {
          try {
            transport.close()
          } catch (_: Exception) {}
        }

        val appendSentFolder = payload.strVal("appendToFolder")
        if (appendSentFolder.isNotBlank() && config.strVal("imapHost").isNotBlank()) {
          try {
            withImapStore(config) { store ->
              val sent = store.getFolder(appendSentFolder)
              if (sent.exists()) {
                mimeMsg.setFlag(Flags.Flag.SEEN, true)
                sent.appendMessages(arrayOf(mimeMsg))
              }
            }
          } catch (_: Exception) {
            // Do not fail send if server auto-appends to Sent
          }
        }

        mapOf(
          "sent" to true,
          "messageId" to (mimeMsg.messageID ?: "")
        )
      }
    }

    AsyncFunction("appendDraft") { config: Map<String, Any?>, draftsFolder: String, payload: Map<String, Any?>, promise: Promise ->
      launchMailTask(promise) {
        ensureMailcapConfigured()
        val session = createImapSession(config)
        val mimeMsg = buildMimeMessage(session, config, payload)
        mimeMsg.setFlag(Flags.Flag.DRAFT, true)
        mimeMsg.setFlag(Flags.Flag.SEEN, true)

        withImapStore(config) { store ->
          val folder = store.getFolder(draftsFolder)
          if (!folder.exists()) {
            throw IllegalStateException("Drafts folder '$draftsFolder' does not exist")
          }
          folder.appendMessages(arrayOf(mimeMsg))
        }

        mapOf(
          "saved" to true,
          "messageId" to (mimeMsg.messageID ?: "")
        )
      }
    }

    AsyncFunction("startIdle") { accountId: String, config: Map<String, Any?>, folderName: String, promise: Promise ->
      try {
        ensureMailcapConfigured()
        stopIdleSession(accountId)

        val job = ioScope.launch {
          var backoffMs = 3_000L
          while (isActive) {
            var store: Store? = null
            var folder: Folder? = null
            try {
              emitIdleState(accountId, folderName, "connecting", null)
              val session = createImapSession(config)
              val activeStore = openImapStore(session, config)
              store = activeStore
              activeStore.connect(
                config.strVal("imapHost").trim(),
                config.intVal("imapPort", 993),
                config.strVal("email").trim(),
                config.strVal("secret")
              )
              idleStores[accountId] = activeStore

              val activeFolder = activeStore.getFolder(folderName)
              folder = activeFolder
              activeFolder.open(Folder.READ_ONLY)
              backoffMs = 3_000L
              emitIdleState(accountId, folderName, "connected", null)

              activeFolder.addMessageCountListener(object : MessageCountAdapter() {
                override fun messagesAdded(ev: MessageCountEvent) {
                  val uidFolder = activeFolder as? UIDFolder
                  val uids = ev.messages.mapNotNull { m ->
                    try {
                      uidFolder?.getUID(m)?.toDouble()
                    } catch (_: Exception) {
                      null
                    }
                  }
                  sendEvent(
                    "onIdleNewMail",
                    mapOf(
                      "accountId" to accountId,
                      "folderName" to folderName,
                      "count" to ev.messages.size,
                      "uids" to uids
                    )
                  )
                }
              })

              activeFolder.addMessageChangedListener(object : MessageChangedListener {
                override fun messageChanged(ev: MessageChangedEvent) {
                  val uidFolder = activeFolder as? UIDFolder
                  val uid = try {
                    uidFolder?.getUID(ev.message)?.toDouble() ?: -1.0
                  } catch (_: Exception) {
                    -1.0
                  }
                  sendEvent(
                    "onIdleFlagsChanged",
                    mapOf(
                      "accountId" to accountId,
                      "folderName" to folderName,
                      "uid" to uid
                    )
                  )
                }
              })

              val idleMethod = activeFolder.javaClass.methods.firstOrNull {
                it.name == "idle" && it.parameterTypes.isEmpty()
              }

              if (idleMethod != null) {
                while (isActive && activeFolder.isOpen && activeStore.isConnected) {
                  idleMethod.invoke(activeFolder)
                }
              } else {
                while (isActive && activeFolder.isOpen && activeStore.isConnected) {
                  delay(45_000L)
                  activeFolder.messageCount
                }
              }
            } catch (ce: CancellationException) {
              throw ce
            } catch (e: Exception) {
              emitIdleState(accountId, folderName, "reconnecting", e.message ?: "IDLE interrupted")
              delay(backoffMs)
              backoffMs = min(backoffMs * 2L, 60_000L)
            } finally {
              safeClose(folder)
              try {
                store?.close()
              } catch (_: Exception) {}
              idleStores.remove(accountId)
            }
          }
          emitIdleState(accountId, folderName, "stopped", null)
        }

        idleJobs[accountId] = job
        promise.resolve(mapOf("started" to true, "accountId" to accountId))
      } catch (e: Exception) {
        promise.reject("IDLE_START_ERROR", e.message ?: "Failed to start IDLE", e)
      }
    }

    AsyncFunction("stopIdle") { accountId: String, promise: Promise ->
      stopIdleSession(accountId)
      promise.resolve(mapOf("stopped" to true, "accountId" to accountId))
    }
  }

  private fun <T> launchMailTask(promise: Promise, block: () -> T) {
    ioScope.launch {
      try {
        val result = block()
        promise.resolve(result)
      } catch (e: Exception) {
        val rootMsg = e.cause?.message ?: e.message ?: e.javaClass.simpleName
        promise.reject("ANGUS_MAIL_ERROR", rootMsg, e)
      }
    }
  }

  private fun stopIdleSession(accountId: String) {
    idleJobs.remove(accountId)?.cancel()
    try {
      idleStores.remove(accountId)?.close()
    } catch (_: Exception) {}
  }

  private fun stopAllIdleSessions() {
    for (key in idleJobs.keys.toList()) {
      stopIdleSession(key)
    }
  }

  private fun emitIdleState(accountId: String, folderName: String, state: String, error: String?) {
    try {
      sendEvent(
        "onIdleState",
        mapOf(
          "accountId" to accountId,
          "folderName" to folderName,
          "state" to state,
          "error" to error
        )
      )
    } catch (_: Exception) {}
  }

  private fun ensureMailcapConfigured() {
    Thread.currentThread().contextClassLoader = AngusMailModule::class.java.classLoader
    if (mailcapInitialized) return
    synchronized(this) {
      if (mailcapInitialized) return
      val mc = (CommandMap.getDefaultCommandMap() as? MailcapCommandMap) ?: MailcapCommandMap()
      mc.addMailcap("text/html;; x-java-content-handler=${text_html::class.java.name}")
      mc.addMailcap("text/xml;; x-java-content-handler=${text_xml::class.java.name}")
      mc.addMailcap("text/plain;; x-java-content-handler=${text_plain::class.java.name}")
      mc.addMailcap("multipart/*;; x-java-content-handler=${multipart_mixed::class.java.name}")
      mc.addMailcap("message/rfc822;; x-java-content-handler=${message_rfc822::class.java.name}")
      CommandMap.setDefaultCommandMap(mc)
      mailcapInitialized = true
    }
  }

  private fun imapProtocol(config: Map<String, Any?>): String {
    val security = config.strVal("imapSecurity", "ssl").lowercase()
    return if (security == "ssl" || security == "tls") "imaps" else "imap"
  }

  private fun smtpProtocol(config: Map<String, Any?>): String {
    val security = config.strVal("smtpSecurity", "ssl").lowercase()
    return if (security == "ssl" || security == "tls") "smtps" else "smtp"
  }

  private fun createImapSession(config: Map<String, Any?>): Session {
    val proto = imapProtocol(config)
    val security = config.strVal("imapSecurity", "ssl").lowercase()
    val authType = config.strVal("authType", "password").lowercase()
    val props = Properties().apply {
      put("mail.store.protocol", proto)
      put("mail.$proto.host", config.strVal("imapHost"))
      put("mail.$proto.port", config.intVal("imapPort", 993).toString())
      put("mail.$proto.connectiontimeout", "15000")
      put("mail.$proto.timeout", "25000")
      put("mail.$proto.writetimeout", "25000")
      put("mail.$proto.ssl.protocols", "TLSv1.2 TLSv1.3")
      put("mail.$proto.ssl.checkserveridentity", "true")
      if (proto == "imaps") {
        put("mail.imaps.ssl.enable", "true")
        put("mail.imaps.ssl.checkserveridentity", "true")
      } else if (security == "starttls") {
        put("mail.imap.starttls.enable", "true")
        put("mail.imap.starttls.required", "true")
      }
      if (authType == "oauth2" || authType == "xoauth2") {
        put("mail.$proto.auth.mechanisms", "XOAUTH2")
        put("mail.$proto.auth.login.disable", "true")
        put("mail.$proto.auth.plain.disable", "true")
      }
    }
    return Session.getInstance(props).also { registerAngusProviders(it) }
  }

  private fun registerAngusProviders(session: Session) {
    try {
      session.addProvider(Provider(Provider.Type.STORE, "imaps", IMAPSSLStore::class.java.name, "Eclipse Angus", "2.0.3"))
      session.addProvider(Provider(Provider.Type.STORE, "imap", IMAPStore::class.java.name, "Eclipse Angus", "2.0.3"))
      session.addProvider(Provider(Provider.Type.TRANSPORT, "smtps", SMTPSSLTransport::class.java.name, "Eclipse Angus", "2.0.3"))
      session.addProvider(Provider(Provider.Type.TRANSPORT, "smtp", SMTPTransport::class.java.name, "Eclipse Angus", "2.0.3"))
    } catch (_: Throwable) {
      // Direct instantiation fallback below still guarantees zero NoSuchProviderException!
    }
  }

  private fun openImapStore(session: Session, config: Map<String, Any?>): Store {
    val proto = imapProtocol(config)
    return try {
      session.getStore(proto)
    } catch (_: Throwable) {
      if (proto == "imaps") IMAPSSLStore(session, null) else IMAPStore(session, null)
    }
  }

  private fun openSmtpTransport(session: Session, config: Map<String, Any?>): Transport {
    val proto = smtpProtocol(config)
    return try {
      session.getTransport(proto)
    } catch (_: Throwable) {
      if (proto == "smtps") SMTPSSLTransport(session, null) else SMTPTransport(session, null)
    }
  }

  private fun createSmtpSession(config: Map<String, Any?>): Session {
    val proto = smtpProtocol(config)
    val security = config.strVal("smtpSecurity", "ssl").lowercase()
    val authType = config.strVal("authType", "password").lowercase()
    val props = Properties().apply {
      put("mail.transport.protocol", proto)
      put("mail.$proto.host", config.strVal("smtpHost"))
      put("mail.$proto.port", config.intVal("smtpPort", 465).toString())
      put("mail.$proto.auth", "true")
      put("mail.$proto.connectiontimeout", "15000")
      put("mail.$proto.timeout", "30000")
      put("mail.$proto.writetimeout", "30000")
      put("mail.$proto.ssl.protocols", "TLSv1.2 TLSv1.3")
      put("mail.$proto.ssl.checkserveridentity", "true")
      if (proto == "smtps") {
        put("mail.smtps.ssl.enable", "true")
        put("mail.smtps.ssl.checkserveridentity", "true")
      } else if (security == "starttls") {
        put("mail.smtp.starttls.enable", "true")
        put("mail.smtp.starttls.required", "true")
      }
      if (authType == "oauth2" || authType == "xoauth2") {
        put("mail.$proto.auth.mechanisms", "XOAUTH2")
        put("mail.$proto.auth.login.disable", "true")
        put("mail.$proto.auth.plain.disable", "true")
      }
    }
    return Session.getInstance(props).also { registerAngusProviders(it) }
  }

  private fun <T> withImapStore(config: Map<String, Any?>, block: (Store) -> T): T {
    val session = createImapSession(config)
    val store = openImapStore(session, config)
    store.connect(
      config.strVal("imapHost").trim(),
      config.intVal("imapPort", 993),
      config.strVal("email").trim(),
      config.strVal("secret")
    )
    return try {
      block(store)
    } finally {
      try {
        store.close()
      } catch (_: Exception) {}
    }
  }

  private fun buildMimeMessage(
    session: Session,
    config: Map<String, Any?>,
    payload: Map<String, Any?>
  ): MimeMessage {
    val msg = MimeMessage(session)
    val fromEmail = payload.strVal("fromEmail", config.strVal("email"))
    val fromName = payload.strVal("fromName", config.strVal("displayName"))
    if (fromName.isNotBlank()) {
      msg.setFrom(InternetAddress(fromEmail, fromName, "UTF-8"))
    } else {
      msg.setFrom(InternetAddress(fromEmail))
    }

    addRecipientList(msg, Message.RecipientType.TO, payload["to"] as? List<*>)
    addRecipientList(msg, Message.RecipientType.CC, payload["cc"] as? List<*>)
    addRecipientList(msg, Message.RecipientType.BCC, payload["bcc"] as? List<*>)

    msg.setSubject(payload.strVal("subject"), "UTF-8")
    msg.sentDate = Date()

    val inReplyTo = payload.strVal("inReplyTo")
    if (inReplyTo.isNotBlank()) {
      msg.setHeader("In-Reply-To", inReplyTo)
    }
    val references = payload.strVal("references")
    if (references.isNotBlank()) {
      msg.setHeader("References", references)
    }
    when (payload.strVal("priority").lowercase()) {
      "high" -> {
        msg.setHeader("X-Priority", "1")
        msg.setHeader("Importance", "high")
        msg.setHeader("Priority", "urgent")
      }
      "low" -> {
        msg.setHeader("X-Priority", "5")
        msg.setHeader("Importance", "low")
        msg.setHeader("Priority", "non-urgent")
      }
    }
    when (payload.strVal("sensitivity").lowercase()) {
      "personal" -> msg.setHeader("Sensitivity", "Personal")
      "private" -> msg.setHeader("Sensitivity", "Private")
      "confidential" -> msg.setHeader("Sensitivity", "Company-Confidential")
    }

    val textBody = payload.strVal("textBody")
    val rawHtmlBody = payload.strVal("htmlBody")
    val attachments = (payload["attachments"] as? List<*>)?.mapNotNull { it as? Map<*, *> }.orEmpty()

    // Pass 50: Extract embedded data:image/...;base64,... (signature logos) into RFC-2387 multipart/related CID parts!
    data class InlineCidPart(val cid: String, val mimeType: String, val fileName: String, val bytes: ByteArray)
    val inlineParts = mutableListOf<InlineCidPart>()
    val htmlBody = if (rawHtmlBody.contains("data:image/", ignoreCase = true)) {
      val stamp = System.currentTimeMillis().toString(36)
      var seq = 0
      val dataUriRegex = Regex("""(src\s*=\s*["'])data:(image/[a-zA-Z0-9.+-]+);base64,([^"']+)(["'])""", RegexOption.IGNORE_CASE)
      dataUriRegex.replace(rawHtmlBody) { m ->
        val prefix = m.groupValues[1]
        val rawMime = m.groupValues[2].lowercase()
        val mime = if (rawMime == "image/jpg") "image/jpeg" else rawMime
        val cleanB64 = m.groupValues[3].replace(Regex("\\s+"), "")
        val suffix = m.groupValues[4]
        try {
          val decoded = Base64.decode(cleanB64, Base64.DEFAULT)
          if (decoded.isEmpty()) {
            m.value
          } else {
            seq += 1
            val ext = when {
              mime.contains("jpeg") -> "jpg"
              mime.contains("gif") -> "gif"
              mime.contains("webp") -> "webp"
              else -> "png"
            }
            val cid = "sig_logo_${stamp}_$seq@mymail.local"
            inlineParts.add(InlineCidPart(cid, mime, "signature_logo_$seq.$ext", decoded))
            "${prefix}cid:$cid$suffix"
          }
        } catch (_: Throwable) {
          m.value
        }
      }
    } else {
      rawHtmlBody
    }

    fun buildHtmlBodyPart(): MimeBodyPart {
      if (inlineParts.isEmpty()) {
        return MimeBodyPart().apply { setContent(htmlBody, "text/html; charset=UTF-8") }
      }
      val related = MimeMultipart("related")
      related.addBodyPart(MimeBodyPart().apply { setContent(htmlBody, "text/html; charset=UTF-8") })
      for (ip in inlineParts) {
        val imgPart = MimeBodyPart().apply {
          dataHandler = DataHandler(ByteArrayDataSource(ip.bytes, ip.mimeType))
          setHeader("Content-Type", "${ip.mimeType}; name=\"${ip.fileName}\"")
          setHeader("Content-ID", "<${ip.cid}>")
          setHeader("Content-Transfer-Encoding", "base64")
          disposition = Part.INLINE
          fileName = ip.fileName
        }
        related.addBodyPart(imgPart)
      }
      return MimeBodyPart().apply { setContent(related) }
    }

    if (attachments.isEmpty()) {
      if (htmlBody.isNotBlank() && textBody.isNotBlank()) {
        val alt = MimeMultipart("alternative")
        alt.addBodyPart(MimeBodyPart().apply { setText(textBody, "UTF-8", "plain") })
        alt.addBodyPart(buildHtmlBodyPart())
        msg.setContent(alt)
      } else if (htmlBody.isNotBlank()) {
        if (inlineParts.isNotEmpty()) {
          val related = MimeMultipart("related")
          related.addBodyPart(MimeBodyPart().apply { setContent(htmlBody, "text/html; charset=UTF-8") })
          for (ip in inlineParts) {
            related.addBodyPart(MimeBodyPart().apply {
              dataHandler = DataHandler(ByteArrayDataSource(ip.bytes, ip.mimeType))
              setHeader("Content-Type", "${ip.mimeType}; name=\"${ip.fileName}\"")
              setHeader("Content-ID", "<${ip.cid}>")
              setHeader("Content-Transfer-Encoding", "base64")
              disposition = Part.INLINE
              fileName = ip.fileName
            })
          }
          msg.setContent(related)
        } else {
          msg.setContent(htmlBody, "text/html; charset=UTF-8")
        }
      } else {
        msg.setText(textBody, "UTF-8", "plain")
      }
    } else {
      val mixed = MimeMultipart("mixed")
      val bodyContainer = MimeBodyPart()
      if (htmlBody.isNotBlank() && textBody.isNotBlank()) {
        val alt = MimeMultipart("alternative")
        alt.addBodyPart(MimeBodyPart().apply { setText(textBody, "UTF-8", "plain") })
        alt.addBodyPart(buildHtmlBodyPart())
        bodyContainer.setContent(alt)
      } else if (htmlBody.isNotBlank()) {
        if (inlineParts.isNotEmpty()) {
          val related = MimeMultipart("related")
          related.addBodyPart(MimeBodyPart().apply { setContent(htmlBody, "text/html; charset=UTF-8") })
          for (ip in inlineParts) {
            related.addBodyPart(MimeBodyPart().apply {
              dataHandler = DataHandler(ByteArrayDataSource(ip.bytes, ip.mimeType))
              setHeader("Content-Type", "${ip.mimeType}; name=\"${ip.fileName}\"")
              setHeader("Content-ID", "<${ip.cid}>")
              setHeader("Content-Transfer-Encoding", "base64")
              disposition = Part.INLINE
              fileName = ip.fileName
            })
          }
          bodyContainer.setContent(related)
        } else {
          bodyContainer.setContent(htmlBody, "text/html; charset=UTF-8")
        }
      } else {
        bodyContainer.setText(textBody, "UTF-8", "plain")
      }
      mixed.addBodyPart(bodyContainer)

      for (att in attachments) {
        val rawUri = (att["path"] as? String)?.trim() ?: continue
        var file: File? = null
        if (rawUri.startsWith("content://")) {
          val ctx = appContext.reactContext
          if (ctx != null) {
            try {
              val tmpDir = File(ctx.cacheDir, "smtp_att_tmp").apply { mkdirs() }
              val safeN = ((att["fileName"] as? String)?.takeIf { it.isNotBlank() } ?: "attachment_${System.currentTimeMillis()}").replace(Regex("[^a-zA-Z0-9._-]"), "_")
              val tmpFile = File(tmpDir, safeN)
              ctx.contentResolver.openInputStream(Uri.parse(rawUri))?.use { inp ->
                FileOutputStream(tmpFile).use { out -> inp.copyTo(out) }
              }
              if (tmpFile.exists() && tmpFile.length() > 0L) file = tmpFile
            } catch (_: Exception) {}
          }
        } else {
          val decodedPath = try { Uri.decode(rawUri).removePrefix("file://") } catch (_: Exception) { rawUri.removePrefix("file://") }
          val cand1 = File(decodedPath)
          val cand2 = File(rawUri.removePrefix("file://"))
          file = when {
            cand1.exists() -> cand1
            cand2.exists() -> cand2
            else -> null
          }
        }
        val resolvedFile = file ?: continue
        val fileName = (att["fileName"] as? String)?.takeIf { it.isNotBlank() } ?: resolvedFile.name
        val attachPart = MimeBodyPart().apply {
          dataHandler = DataHandler(FileDataSource(resolvedFile))
          this.fileName = MimeUtility.encodeText(fileName, "UTF-8", null)
          disposition = Part.ATTACHMENT
        }
        mixed.addBodyPart(attachPart)
      }
      msg.setContent(mixed)
    }

    msg.saveChanges()
    return msg
  }

  private fun addRecipientList(msg: MimeMessage, type: Message.RecipientType, list: List<*>?) {
    if (list.isNullOrEmpty()) return
    for (item in list) {
      val addr = (item as? String)?.trim() ?: continue
      if (addr.isNotBlank()) {
        msg.addRecipients(type, InternetAddress.parse(addr, false))
      }
    }
  }

  private fun applyFlagChange(
    folder: Folder,
    msgs: Array<Message>,
    flag: Flags.Flag,
    value: Boolean?
  ) {
    if (value != null) {
      folder.setFlags(msgs, Flags(flag), value)
    }
  }

  private fun tryNativeImapMove(src: Folder, msgs: Array<Message>, dst: Folder): Boolean {
    return try {
      val moveMethod = src.javaClass.methods.firstOrNull {
        it.name == "moveMessages" && it.parameterTypes.size == 2
      } ?: return false
      moveMethod.invoke(src, msgs, dst)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun readFolderAttributes(folder: Folder): List<String> {
    return try {
      val m = folder.javaClass.methods.firstOrNull {
        it.name == "getAttributes" && it.parameterTypes.isEmpty()
      } ?: return emptyList()
      val raw = m.invoke(folder) as? Array<*> ?: return emptyList()
      raw.mapNotNull { it as? String }
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun detectSpecialUse(fullName: String, attrs: List<String>): String {
    val lowerAttrs = attrs.map { it.lowercase() }
    return when {
      fullName.equals("INBOX", ignoreCase = true) -> "inbox"
      lowerAttrs.contains("\\sent") -> "sent"
      lowerAttrs.contains("\\drafts") -> "drafts"
      lowerAttrs.contains("\\trash") -> "trash"
      lowerAttrs.contains("\\junk") -> "junk"
      lowerAttrs.contains("\\archive") -> "archive"
      lowerAttrs.contains("\\all") -> "all"
      lowerAttrs.contains("\\flagged") -> "flagged"
      fullName.contains("sent", ignoreCase = true) -> "sent"
      fullName.contains("draft", ignoreCase = true) -> "drafts"
      fullName.contains("trash", ignoreCase = true) || fullName.contains("bin", ignoreCase = true) -> "trash"
      fullName.contains("spam", ignoreCase = true) || fullName.contains("junk", ignoreCase = true) -> "junk"
      fullName.contains("archive", ignoreCase = true) -> "archive"
      else -> "custom"
    }
  }

  private fun parseAddresses(addrs: Array<Address>?): List<Map<String, String>> {
    if (addrs == null) return emptyList()
    return addrs.mapNotNull { addr ->
      when (addr) {
        is InternetAddress -> mapOf(
          "name" to safeDecodeText(addr.personal ?: ""),
          "email" to (addr.address ?: "")
        )
        else -> mapOf(
          "name" to "",
          "email" to addr.toString()
        )
      }
    }
  }

  private fun firstHeader(msg: Message, name: String): String {
    return try {
      safeDecodeText(msg.getHeader(name)?.firstOrNull() ?: "")
    } catch (_: Exception) {
      ""
    }
  }

  private fun safeDecodeText(raw: String): String {
    if (raw.isBlank()) return ""
    return try {
      MimeUtility.decodeText(raw)
    } catch (_: Exception) {
      raw
    }
  }

  private fun cleanMimeType(raw: String?): String {
    if (raw.isNullOrBlank()) return "application/octet-stream"
    return raw.substringBefore(";").trim().lowercase()
  }

  private fun extractQuickSnippet(msg: Message): String {
    return try {
      val c = MimeCollector(collectBinaries = false)
      c.walk(msg)
      buildSnippet(c.textPlain.toString(), c.textHtml.toString())
    } catch (_: Exception) {
      ""
    }
  }

  private fun buildSnippet(plain: String, html: String): String {
    val source = if (plain.isNotBlank()) {
      plain
    } else {
      html
        .replace(Regex("(?is)<style[^>]*>.*?</style>"), " ")
        .replace(Regex("(?is)<script[^>]*>.*?</script>"), " ")
        .replace(Regex("<[^>]+>"), " ")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
    }
    val compact = source.replace(Regex("\\s+"), " ").trim()
    return if (compact.length > 220) compact.substring(0, 220) else compact
  }

  private fun findLeafPartByIndex(root: Part, targetIndex: Int): Part? {
    var cursor = 0
    fun search(part: Part): Part? {
      if (part.isMimeType("multipart/*")) {
        val mp = part.content as? Multipart ?: return null
        for (i in 0 until mp.count) {
          val hit = search(mp.getBodyPart(i))
          if (hit != null) return hit
        }
        return null
      }
      val current = cursor
      cursor += 1
      return if (current == targetIndex) part else null
    }
    return search(root)
  }

  private inner class MimeCollector(private val collectBinaries: Boolean = true) {
    val textPlain = StringBuilder()
    val textHtml = StringBuilder()
    val inlineImages = mutableMapOf<String, String>()
    val attachments = mutableListOf<Map<String, Any?>>()
    private var leafIndex = 0

    fun walk(part: Part) {
      if (part.isMimeType("multipart/*")) {
        val mp = try {
          part.content as? Multipart
        } catch (_: Exception) {
          null
        } ?: return
        for (i in 0 until mp.count) {
          walk(mp.getBodyPart(i))
        }
        return
      }

      val currentIndex = leafIndex
      leafIndex += 1

      val disposition = part.disposition?.lowercase() ?: ""
      val rawFileName = part.fileName
      val decodedFileName = if (rawFileName != null) safeDecodeText(rawFileName) else ""
      val mimeType = cleanMimeType(part.contentType)
      val rawCid = try {
        part.getHeader("Content-ID")?.firstOrNull()
      } catch (_: Exception) {
        null
      }
      val cid = rawCid?.trim()?.removePrefix("<")?.removeSuffix(">") ?: ""

      val isExplicitAttachment =
        disposition.equals(Part.ATTACHMENT, ignoreCase = true) ||
          part.isMimeType("message/rfc822") ||
          (decodedFileName.isNotBlank() && cid.isBlank())

      if (!isExplicitAttachment && cid.isBlank() && part.isMimeType("text/plain")) {
        val content = readPartAsString(part)
        if (content.isNotBlank()) {
          if (textPlain.isNotEmpty()) textPlain.append("\n")
          textPlain.append(content)
        }
        return
      }

      if (!isExplicitAttachment && cid.isBlank() && part.isMimeType("text/html")) {
        val content = readPartAsString(part)
        if (content.isNotBlank()) {
          if (textHtml.isNotEmpty()) textHtml.append("\n")
          textHtml.append(content)
        }
        return
      }

      if (cid.isNotBlank() && mimeType.startsWith("image/") && collectBinaries) {
        try {
          val bytes = readPartBytesLimited(part, 2 * 1024 * 1024)
          if (bytes != null) {
            val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            inlineImages[cid] = "data:$mimeType;base64,$b64"
          }
        } catch (_: Exception) {}
      }

      if (isExplicitAttachment || decodedFileName.isNotBlank()) {
        attachments.add(
          mapOf(
            "partIndex" to currentIndex,
            "fileName" to (decodedFileName.ifBlank { "attachment_$currentIndex" }),
            "mimeType" to mimeType,
            "size" to max(0, part.size),
            "contentId" to cid,
            "isInline" to (disposition == Part.INLINE || cid.isNotBlank())
          )
        )
      }
    }

    private fun readPartAsString(part: Part): String {
      return try {
        val c = part.content
        when (c) {
          is String -> c
          else -> part.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        }
      } catch (_: Exception) {
        ""
      }
    }

    private fun readPartBytesLimited(part: Part, maxBytes: Int): ByteArray? {
      val baos = ByteArrayOutputStream()
      part.inputStream.use { input ->
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
          val r = input.read(buf)
          if (r == -1) break
          total += r
          if (total > maxBytes) return null
          baos.write(buf, 0, r)
        }
      }
      return baos.toByteArray()
    }
  }

  @Suppress("DEPRECATION")
  private fun extractShareIntentPayload(intent: Intent): Map<String, Any?>? {
    val action = intent.action ?: return null
    if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return null
    if (intent.getBooleanExtra("_my_mail_share_consumed", false)) return null
    intent.putExtra("_my_mail_share_consumed", true)

    val ctx = appContext.reactContext ?: appContext.currentActivity?.applicationContext ?: return null
    val cr = ctx.contentResolver

    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT) ?: ""
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)
      ?: intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
      ?: ""
    val toList = intent.getStringArrayExtra(Intent.EXTRA_EMAIL)
      ?.map { it.trim() }
      ?.filter { it.isNotBlank() }
      ?: emptyList()

    val uris = mutableListOf<Uri>()
    if (action == Intent.ACTION_SEND) {
      intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
    } else {
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { list ->
        for (u in list) {
          if (u != null) uris.add(u)
        }
      }
    }
    if (uris.isEmpty()) {
      val clip = intent.clipData
      if (clip != null) {
        for (i in 0 until clip.itemCount) {
          clip.getItemAt(i)?.uri?.let { uris.add(it) }
        }
      }
    }

    val cacheDir = File(ctx.cacheDir, "shared_imports")
    if (!cacheDir.exists()) cacheDir.mkdirs()
    val pruneCutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
    cacheDir.listFiles()?.forEach { old ->
      if (old.isFile && old.lastModified() < pruneCutoff) {
        try { old.delete() } catch (_: Exception) {}
      }
    }

    val maxFiles = 15
    val maxSingleBytes = 25L * 1024L * 1024L
    val maxTotalBytes = 40L * 1024L * 1024L
    var totalCopiedBytes = 0L

    val files = mutableListOf<Map<String, Any?>>()
    for ((idx, uri) in uris.take(maxFiles).withIndex()) {
      if (totalCopiedBytes >= maxTotalBytes) break
      try {
        var displayName = ""
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
          if (c.moveToFirst()) {
            val nameIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (nameIdx >= 0) displayName = c.getString(nameIdx) ?: ""
          }
        }
        val detectedMime = cr.getType(uri)
          ?: intent.type?.takeIf { it.isNotBlank() && it != "*/*" }
          ?: "application/octet-stream"
        val guessedExt = MimeTypeMap.getSingleton().getExtensionFromMimeType(detectedMime) ?: "bin"
        val rawName = displayName.ifBlank { "shared_${idx + 1}.$guessedExt" }
        val safeName = rawName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val outFile = File(cacheDir, "${System.currentTimeMillis()}_${idx}_$safeName")

        var copiedBytes = 0L
        cr.openInputStream(uri)?.use { input ->
          FileOutputStream(outFile).use { output ->
            val buf = ByteArray(16384)
            while (true) {
              val read = input.read(buf)
              if (read == -1) break
              if (copiedBytes + read > maxSingleBytes || totalCopiedBytes + copiedBytes + read > maxTotalBytes) {
                copiedBytes = -1L
                break
              }
              output.write(buf, 0, read)
              copiedBytes += read
            }
          }
        }
        if (copiedBytes < 0L) {
          try { outFile.delete() } catch (_: Exception) {}
        } else if (outFile.exists() && copiedBytes > 0L) {
          totalCopiedBytes += copiedBytes
          files.add(
            mapOf(
              "uri" to "file://${outFile.absolutePath}",
              "fileName" to rawName,
              "mimeType" to detectedMime,
              "sizeBytes" to copiedBytes
            )
          )
        }
      } catch (_: Exception) {
        // Skip unreadable URI cleanly
      }
    }

    if (subject.isBlank() && text.isBlank() && toList.isEmpty() && files.isEmpty()) {
      return null
    }

    return mapOf(
      "subject" to subject,
      "text" to text,
      "to" to toList,
      "files" to files
    )
  }

  private fun safeClose(folder: Folder?, expunge: Boolean = false) {
    if (folder != null && folder.isOpen) {
      try {
        folder.close(expunge)
      } catch (_: Exception) {}
    }
  }

  private fun Map<String, Any?>.strVal(key: String, default: String = ""): String =
    (this[key] as? String) ?: default

  private fun Map<String, Any?>.intVal(key: String, default: Int): Int =
    (this[key] as? Number)?.toInt() ?: default

  private fun Map<String, Any?>.boolVal(key: String, default: Boolean): Boolean =
    (this[key] as? Boolean) ?: default
}

