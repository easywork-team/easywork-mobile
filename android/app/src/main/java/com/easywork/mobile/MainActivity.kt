package com.easywork.mobile

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "EasyWorkApp"

  /**
   * Returns the instance of the [ReactActivityDelegate]. The default delegate is wrapped so Expo
   * modules receive activity lifecycle events (permission results, for example).
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      ReactActivityDelegateWrapper(this, DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled))
}
