package expo.modules.usagestats

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads the system usage-event log and turns it into foreground sessions:
 * one entry per stretch of time an app was on screen.
 */
class UsageStatsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("UsageStats")

    Function("hasPermission") {
      hasUsageAccess()
    }

    Function("openSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    AsyncFunction("getSessions") { startMs: Double, endMs: Double ->
      if (!hasUsageAccess()) {
        throw UsageAccessDeniedException()
      }
      readSessions(startMs.toLong(), endMs.toLong())
    }
  }

  private fun hasUsageAccess(): Boolean {
    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun readSessions(startMs: Long, endMs: Long): List<Map<String, Any>> {
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val pm = context.packageManager
    val ignored = launcherPackages(pm) + context.packageName + "com.android.systemui"
    val events = usm.queryEvents(startMs, endMs)
    val event = UsageEvents.Event()
    val open = HashMap<String, Long>()
    val sessions = ArrayList<Map<String, Any>>()
    val labels = HashMap<String, String>()

    fun close(pkg: String, at: Long) {
      val from = open.remove(pkg) ?: return
      if (at <= from || pkg in ignored) return
      val name = labels.getOrPut(pkg) { labelOf(pm, pkg) }
      sessions.add(mapOf("packageName" to pkg, "appName" to name, "start" to from.toDouble(), "end" to at.toDouble()))
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          // Only one app is in front at a time: a new one closes any other open session.
          for (other in open.keys.toList()) if (other != pkg) close(other, event.timeStamp)
          if (!open.containsKey(pkg)) open[pkg] = event.timeStamp
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> close(pkg, event.timeStamp)
        UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.DEVICE_SHUTDOWN ->
          for (other in open.keys.toList()) close(other, event.timeStamp)
      }
    }
    val now = minOf(endMs, System.currentTimeMillis())
    for (other in open.keys.toList()) close(other, now)
    return sessions
  }

  private fun launcherPackages(pm: PackageManager): Set<String> {
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    return pm.queryIntentActivities(home, 0).mapNotNull { it.activityInfo?.packageName }.toSet()
  }

  private fun labelOf(pm: PackageManager, pkg: String): String =
    try {
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (e: PackageManager.NameNotFoundException) {
      pkg.substringAfterLast('.')
    }
}

class UsageAccessDeniedException :
  expo.modules.kotlin.exception.CodedException("ERR_USAGE_ACCESS", "Usage access is not granted. Call openSettings() and enable it for this app.", null)
