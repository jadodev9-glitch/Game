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
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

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
                        repository.resetSessionHints()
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
    var bootstrap by remember { mutableStateOf<CloudBootstrapData?>(null) }
    var loadingCloud by remember { mutableStateOf(true) }
    val webViewHolder = remember { mutableStateOf<WebView?>(null) }
    val bridgeRef = remember { mutableStateOf<((CloudBootstrapData) -> Unit)?>(null) }

    LaunchedEffect(Unit) {
        repository.resetSessionHints()
        // Phase 1: Instant cache-first parallel boot (usually < 25ms).
        val cached = repository.loadCachedBootstrap()
        if (cached != null) {
            bootstrap = cached
            loadingCloud = false
            // Refresh live from Firestore in background without blocking gameplay launch.
            scope.launch(Dispatchers.IO) {
                repository.loadBootstrapData().onSuccess { fresh ->
                    bridgeRef.value?.invoke(fresh)
                }
            }
        } else {
            // Cold first launch with empty cache: bounded parallel fetch so startup never hangs.
            val loaded = withTimeoutOrNull(2800L) {
                repository.loadBootstrapData().getOrNull()
            }
            bootstrap = loaded ?: CloudBootstrapData(
                saveJson = null,
                settingsJson = null,
                totalRuns = 0,
                bestFloor = 0,
                victories = 0
            )
            loadingCloud = false
            if (loaded == null) {
                scope.launch(Dispatchers.IO) {
                    repository.loadBootstrapData().onSuccess { fresh ->
                        bridgeRef.value?.invoke(fresh)
                    }
                }
            }
        }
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

    DisposableEffect(Unit) {
        onDispose {
            bridgeRef.value = null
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
            val (wv, applyFresh) = createGameWebView(
                activityContext = ctx,
                initialData = initialData,
                userEmail = userEmail,
                repository = repository,
                scope = scope,
                onSignOut = onSignOut
            )
            bridgeRef.value = applyFresh
            webViewHolder.value = wv
            onWebViewAttached(wv)
            wv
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
): Pair<WebView, (CloudBootstrapData) -> Unit> {
    val totalRuns = AtomicInteger(initialData.totalRuns)
    val bestFloor = AtomicInteger(initialData.bestFloor)
    val victories = AtomicInteger(initialData.victories)
    val totalKills = AtomicInteger(initialData.totalKills)
    val lastLatencyMs = AtomicLong(initialData.latencyMs)
    val recentRunsJson = AtomicReference(initialData.recentRunsJson)
    val pendingSaveJob = AtomicReference<Job?>(null)
    val pendingSettingsJob = AtomicReference<Job?>(null)
    val latestStatus = AtomicReference(if (initialData.fromCache) "CACHED" else "SYNCED")

    fun buildMetaJson(syncStatus: String): String = JSONObject().apply {
        put("email", userEmail)
        put("totalRuns", totalRuns.get())
        put("bestFloor", bestFloor.get())
        put("victories", victories.get())
        put("totalKills", totalKills.get())
        put("latencyMs", lastLatencyMs.get())
        put("recentRuns", runCatching { JSONArray(recentRunsJson.get()) }.getOrDefault(JSONArray()))
        put("status", syncStatus)
    }.toString()

    val wv = WebView(activityContext)

    fun pushStatusToJs(status: String) {
        latestStatus.set(status)
        val metaQuoted = JSONObject.quote(buildMetaJson(status))
        wv.post {
            wv.evaluateJavascript(
                "window.onCloudMetaUpdated && window.onCloudMetaUpdated($metaQuoted);",
                null
            )
        }
    }

    fun applyFreshBootstrap(fresh: CloudBootstrapData) {
        totalRuns.set(fresh.totalRuns)
        bestFloor.set(fresh.bestFloor)
        victories.set(fresh.victories)
        totalKills.set(fresh.totalKills)
        lastLatencyMs.set(fresh.latencyMs)
        recentRunsJson.set(fresh.recentRunsJson)
        latestStatus.set("SYNCED")
        val saveArg = if (fresh.saveJson != null) JSONObject.quote(fresh.saveJson) else "null"
        val setArg = if (fresh.settingsJson != null) JSONObject.quote(fresh.settingsJson) else "null"
        val metaArg = JSONObject.quote(buildMetaJson("SYNCED"))
        wv.post {
            wv.evaluateJavascript(
                "window.onCloudDataLoaded && window.onCloudDataLoaded($saveArg, $setArg, $metaArg);",
                null
            )
        }
    }

    val cloudBridge = object {
        @JavascriptInterface
        fun saveProgress(json: String) {
            val parsed = runCatching { GameSave.fromGameJson(json) }.getOrNull() ?: return
            pendingSaveJob.getAndSet(
                scope.launch(Dispatchers.IO) {
                    delay(180L)
                    pushStatusToJs("SYNCING...")
                    repository.saveProgress(parsed)
                        .onSuccess { ms ->
                            lastLatencyMs.set(ms)
                            pushStatusToJs("SYNCED")
                        }
                        .onFailure { pushStatusToJs("SYNC FAILED") }
                }
            )?.cancel()
        }

        @JavascriptInterface
        fun clearProgress() {
            pendingSaveJob.getAndSet(null)?.cancel()
            scope.launch(Dispatchers.IO) {
                pushStatusToJs("SYNCING...")
                repository.clearProgress()
                    .onSuccess { ms ->
                        lastLatencyMs.set(ms)
                        pushStatusToJs("SYNCED")
                    }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun saveSettings(json: String) {
            val parsed = runCatching { GameSettings.fromGameJson(json) }.getOrNull() ?: return
            pendingSettingsJob.getAndSet(
                scope.launch(Dispatchers.IO) {
                    delay(240L)
                    pushStatusToJs("SYNCING...")
                    repository.saveSettings(parsed)
                        .onSuccess { ms ->
                            lastLatencyMs.set(ms)
                            pushStatusToJs("SYNCED")
                        }
                        .onFailure { pushStatusToJs("SYNC FAILED") }
                }
            )?.cancel()
        }

        @JavascriptInterface
        fun logRun(json: String) {
            val parsed = runCatching { MissionRun.fromGameJson(json) }.getOrNull() ?: return
            scope.launch(Dispatchers.IO) {
                pushStatusToJs("SYNCING...")
                repository.logMissionRun(parsed)
                    .onSuccess { (id, ms) ->
                        lastLatencyMs.set(ms)
                        totalRuns.incrementAndGet()
                        bestFloor.updateAndGet { cur -> maxOf(cur, parsed.floorReached) }
                        if (parsed.outcome == "victory") victories.incrementAndGet()
                        totalKills.addAndGet(parsed.kills)
                        val updatedArr = JSONArray().apply {
                            put(parsed.copy(id = id).toSummaryJson())
                            val prev = runCatching { JSONArray(recentRunsJson.get()) }.getOrDefault(JSONArray())
                            for (i in 0 until minOf(prev.length(), 11)) put(prev.get(i))
                        }
                        recentRunsJson.set(updatedArr.toString())
                        pushStatusToJs("SYNCED")
                    }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

        @JavascriptInterface
        fun getCloudMeta(): String = buildMetaJson(latestStatus.get())

        @JavascriptInterface
        fun refreshCloud() {
            scope.launch(Dispatchers.IO) {
                pushStatusToJs("SYNCING...")
                repository.loadBootstrapData()
                    .onSuccess { applyFreshBootstrap(it) }
                    .onFailure { pushStatusToJs("SYNC FAILED") }
            }
        }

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
                val metaArg = JSONObject.quote(buildMetaJson(latestStatus.get()))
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

    return wv to ::applyFreshBootstrap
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
