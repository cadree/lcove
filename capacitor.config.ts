import type { CapacitorConfig } from "@capacitor/cli";
import { NATIVE_APP_ID, NATIVE_APP_NAME } from "./src/config/nativeIds";

/**
 * appId is the existing App Store Connect bundle id for ETHER by LCOVE.
 * Do not replace it. Apple ID 6758372010, team 926NTNU4M7.
 *
 * Do not set `server.url`. That key loads a dev server instead of the
 * bundled web assets and must stay unset for TestFlight and App Store builds.
 * `server.iosScheme` is also unset so the WebView keeps the default
 * capacitor://localhost origin. Live streaming calls getUserMedia, which
 * needs that local secure context.
 *
 * `ios.scheme` is the Xcode build scheme (default "App"), not a URL scheme.
 * Auth return links use NATIVE_APP_ID in Info.plist and getAuthRedirectUrl.
 *
 * YouTube and Vimeo posts play inline. Capacitor's WKWebView already sets
 * allowsInlineMediaPlayback and an empty mediaTypesRequiringUserActionForPlayback
 * list. Do not set limitsNavigationsToAppBoundDomains. That setting blocks
 * the player hosts, and getUserMedia still needs the capacitor://localhost
 * origin, so iosScheme stays unset.
 *
 * YouTube error 153 is a missing https referrer. The native app does not
 * iframe youtube-nocookie.com directly. It iframes
 * https://etherbylcove.com/embed/player, and that page embeds the player.
 * Changing the WebView scheme would not give YouTube a referrer it accepts.
 */
const config: CapacitorConfig = {
  appId: NATIVE_APP_ID,
  appName: NATIVE_APP_NAME,
  webDir: "dist",
  ios: {
    // Takes effect only in the next App Store / TestFlight binary. Live
    // updates cannot change this. "always" on 1.0.6 / 1.0.5 insets the
    // WebView and is the main cause of the launch wordmark jumping down.
    // Already queued for that native build; the web splash compensates on
    // current binaries and stops once the viewport is full-screen.
    contentInset: "never",
    preferredContentMode: "mobile",
    allowsLinkPreview: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: "#08080A",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
      splashFullScreen: true,
      splashImmersive: true,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#08080A",
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
    CapacitorCookies: {
      enabled: true,
    },
    CapacitorHttp: {
      enabled: true,
    },
    // Self-hosted live updates. No Capgo cloud. autoUpdate true applies a
    // downloaded bundle the next time the app backgrounds. updateUrl is our
    // Pages Function. resetWhenUpdate drops old zips after a new store binary.
    CapacitorUpdater: {
      autoUpdate: true,
      updateUrl: "https://etherbylcove.com/native-updates",
      resetWhenUpdate: true,
      appReadyTimeout: 10000,
      // Empty strings turn off the plugin's default reporting to Capgo's
      // servers (install stats and channel lookups). Updates still come only
      // from updateUrl above.
      statsUrl: "",
      channelUrl: "",
    },
  },
};

export default config;
