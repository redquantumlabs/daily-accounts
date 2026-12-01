package com.rql.dailyaccounts

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class ScheduledExpensePackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
        return if (name == "ScheduledExpenseAlarm") {
            ScheduledExpenseAlarmModule(reactContext)
        } else {
            null
        }
    }

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
        return ReactModuleInfoProvider {
            mapOf(
                "ScheduledExpenseAlarm" to ReactModuleInfo(
                    "ScheduledExpenseAlarm",
                    ScheduledExpenseAlarmModule::class.java.name,
                    false,
                    false,
                    false,
                    false,
                )
            )
        }
    }
}
