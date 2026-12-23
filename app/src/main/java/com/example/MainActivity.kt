package com.example

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.example.firebase.BreachAuthScreen
import com.example.firebase.CloudBootstrapData
import com.example.firebase.GameCloudRepository
import com.example.firebase.GameSave
import com.example.firebase.GameSettings
import com.example.firebase.MissionRun
import com.example.firebase.attemptAutoSignIn
import com.example.firebase.signInWithGoogle
import com.example.firebase.signOutUser
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.IOException

private const val APP_HOST = "appassets.androidplatform.net"
private const val START_URL = "https://$APP_HOST/index.html"

private val BreachColorScheme = darkColorScheme(
    primary = ComposeColor(0xFFD4AF37),
    onPrimary = ComposeColor(0xFF0B0F14),
    background = ComposeColor(0xFF0B0F14),
    surface = ComposeColor(0xFF11161D),
    onBackground = ComposeColor(0xFFE6EDF5),
    onSurface = ComposeColor(0xFFE6EDF5)
)

class MainActivity : ComponentActivity() {

    private var activeWebView: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        hideSystemBars()

        val repository = GameCloudRepository(applicationContext)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = activeWebView
                if (wv == null) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    isEnabled = true
                    return
                }
                wv.evaluateJavascript(
                    "(window.onAndroidBack ? window.onAndroidBack() : false)"
                ) { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        setContent {
            MaterialTheme(colorScheme = BreachColorScheme) {
                BreachAppRoot(
                    repository = repository,
                    onWebViewAttached = { wv -> activeWebView = wv },
                    onWebViewDetached = { wv -> if (activeWebView === wv) activeWebView = null }
                )
            }
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onResume() {
        super.onResume()
        activeWebView?.onResume()
        activeWebView?.resumeTimers()
        hideSystemBars()
    }

    override fun onPause() {
        activeWebView?.onPause()
        super.onPause()
    }
}

@Composable
private fun BreachAppRoot(
    repository: GameCloudRepository,
    onWebViewAttached: (WebView) -> Unit,
    onWebViewDetached: (WebView) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val auth = remember { Firebase.auth }

    var currentUid by remember { mutableStateOf(auth.currentUser?.uid) }
    var currentEmail by remember { mutableStateOf(auth.currentUser?.email.orEmpty()) }
    var authBusy by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }

    DisposableEffect(auth) {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            val user = firebaseAuth.currentUser
            currentUid = user?.uid
            currentEmail = user?.email.orEmpty()
        }
        auth.addAuthStateListener(listener)
        onDispose { auth.removeAuthStateListener(listener) }
    }

    LaunchedEffect(Unit) {
        if (auth.currentUser == null) {
            attemptAutoSignIn(context)
        }
    }

    val uid = currentUid
    if (uid == null) {
        BreachAuthScreen(
            isBusy = authBusy,
            errorMessage = authError,
            onSignInClick = {
                if (authBusy) return@BreachAuthScreen
                authBusy = true
                authError = null
                scope.launch {
                    val result = signInWithGoogle(context)
                    result.onFailure { err ->
                        authError = if (err is GetCredentialCancellationException) {
                            "Sign-in cancelled. Tap to try again."
                        } else {
                            err.localizedMessage ?: "Google Sign-In failed. Please try again."
                        }
                    }
                    authBusy = false
                }
            }
        )
    } else {
        key(uid) {
            AuthenticatedGameHost(
                userEmail = currentEmail,
                repository = repository,
                scope = scope,
                onSignOut = {
                    scope.launch {
                        WebStorage.getInstance().deleteAllData()
                        signOutUser(context)
                    }
                },
                onWebViewAttached = onWebViewAttached,
                onWebViewDetached = onWebViewDetached
            )
        }
    }
}

@Composable
private fun AuthenticatedGameHost(
    userEmail: String,
    repository: GameCloudRepository,
    scope: CoroutineScope,
    onSignOut: () -> Unit,
    onWebViewAttached: (WebView) -> Unit,
    onWebViewDetached: (WebView) -> Unit
) {
    val context = LocalContext.current
    var bootstrap by remember { mutableStateOf<CloudBootstrapData?>(null) }
    var loadingCloud by remember { mutableStateOf(true) }

    LaunchedEffect(Unit) {
        val loaded = repository.loadBootstrapData()
        bootstrap = loaded.getOrElse {
            CloudBootstrapData(
                saveJson = null,
                settingsJson = null,
                totalRuns = 0,
                bestFloor = 0,
                victories = 0
            )
        }
        loadingCloud = false
    }

    if (loadingCloud) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ComposeColor(0xFF0B0F14)),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(32.dp),
                    color = ComposeColor(0xFFD4AF37),
                    strokeWidth = 3.dp
                )
                Text(
                    text = "SYNCING CLOUD PROFILE...",
                    color = ComposeColor(0xFFD4AF37),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 2.sp
                )
            }
        }
        return
    }

    val initialData = bootstrap ?: CloudBootstrapData(null, null, 0, 0, 0)
    val webViewHolder = remember { mutableStateOf<WebView?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            webViewHolder.value?.let { wv ->
                onWebViewDetached(wv)
                wv.removeJavascriptInterface("AndroidCloud")
                wv.stopLoading()
                wv.destroy()
            }
            webViewHolder.value = null
        }
    }

    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            createGameWebView(
                activityContext = ctx,
                initialData = initialData,
                userEmail = userEmail,
                repository = repository,
                scope = scope,
                onSignOut = onSignOut
            ).also { wv ->
                webViewHolder.value = wv
                onWebViewAttached(wv)
            }
        }
    )
}

@SuppressLint("SetJavaScriptEnabled")
private fun createGameWebView(
    activityContext: android.content.Context,
    initialData: CloudBootstrapData,
    userEmail: String,
    repository: GameCloudRepository,
    scope: CoroutineScope,
    onSignOut: () -> Unit
): WebView {
    var totalRuns = initialData.totalRuns
    var bestFloor = initialData.bestFloor
    var victories = initialData.victories

    fun buildMetaJson(syncStatus: String): String = JSONObject().apply {
        put("email", userEmail)
        put("totalRuns", totalRuns)
        put("bestFloor", bestFloor)
        put("victories", victories)
        put("status", syncStatus)
    }.toString()

    val wv = WebView(activityContext)

    fun pushStatusToJs(status: String) {
        val metaQuoted = JSONObject.quote(buildMetaJson(status))
        wv.post {
            wv.evaluateJavascript(
                "window.onCloudMetaUpdated && window.onCloudMetaUpdated($metaQuoted);",
                null
            )
        }
    }

    val cloudBridge = object {
        @JavascriptInterface
        fun saveProgress(json: String) {
            scope.launch(Dispatchers.IO) {
                val parsed = runCatching { GameSave.fromGameJson(json) }.getOrNull() ?: return@launch
                pushStatusToJs("SYNCING...")
                repository.saveProgress(parsed)
                    .onSuccess { pushStatusToJs("SYNCED") }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun clearProgress() {
            scope.launch(Dispatchers.IO) {
                pushStatusToJs("SYNCING...")
                repository.clearProgress()
                    .onSuccess { pushStatusToJs("SYNCED") }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun saveSettings(json: String) {
            scope.launch(Dispatchers.IO) {
                val parsed = runCatching { GameSettings.fromGameJson(json) }.getOrNull() ?: return@launch
                pushStatusToJs("SYNCING...")
                repository.saveSettings(parsed)
                    .onSuccess { pushStatusToJs("SYNCED") }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun logRun(json: String) {
            scope.launch(Dispatchers.IO) {
                val parsed = runCatching { MissionRun.fromGameJson(json) }.getOrNull() ?: return@launch
                pushStatusToJs("SYNCING...")
                repository.logMissionRun(parsed)
                    .onSuccess {
                        totalRuns += 1
                        if (parsed.floorReached > bestFloor) bestFloor = parsed.floorReached
                        if (parsed.outcome == "victory") victories += 1
                        pushStatusToJs("SYNCED")
                    }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun getCloudMeta(): String = buildMetaJson("SYNCED")

        @JavascriptInterface
        fun requestSignOut() {
            wv.post { onSignOut() }
        }
    }

    wv.apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        setBackgroundColor(Color.parseColor("#0B0F14"))
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        overScrollMode = View.OVER_SCROLL_NEVER

        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }

        addJavascriptInterface(cloudBridge, "AndroidCloud")
        webChromeClient = WebChromeClient()
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.scheme != "https" || uri.host != APP_HOST) return null
                val rawPath = (uri.path ?: "/index.html").removePrefix("/")
                val safePath = if (rawPath.isEmpty()) "index.html" else rawPath
                if (safePath.contains("..") || safePath.startsWith("/")) return null
                return try {
                    val stream = activityContext.assets.open("www/$safePath")
                    WebResourceResponse(mimeTypeFor(safePath), "UTF-8", stream)
                } catch (_: IOException) {
                    WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val saveArg = if (initialData.saveJson != null) JSONObject.quote(initialData.saveJson) else "null"
                val setArg = if (initialData.settingsJson != null) JSONObject.quote(initialData.settingsJson) else "null"
                val metaArg = JSONObject.quote(buildMetaJson("SYNCED"))
                view?.evaluateJavascript(
                    "window.onCloudDataLoaded && window.onCloudDataLoaded($saveArg, $setArg, $metaArg);",
                    null
                )
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return true
                return uri.host != APP_HOST
            }
        }
        loadUrl(START_URL)
    }

    return wv
}

private fun mimeTypeFor(path: String): String = when {
    path.endsWith(".html", ignoreCase = true) -> "text/html"
    path.endsWith(".js", ignoreCase = true) -> "application/javascript"
    path.endsWith(".css", ignoreCase = true) -> "text/css"
    path.endsWith(".json", ignoreCase = true) -> "application/json"
    path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
    path.endsWith(".png", ignoreCase = true) -> "image/png"
    path.endsWith(".jpg", ignoreCase = true) || path.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
    path.endsWith(".webp", ignoreCase = true) -> "image/webp"
    else -> "application/octet-stream"
}
