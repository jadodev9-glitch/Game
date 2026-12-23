package com.example.firebase

import android.content.Context
import com.example.R
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.tasks.await

data class CloudBootstrapData(
    val saveJson: String?,
    val settingsJson: String?,
    val totalRuns: Int,
    val bestFloor: Int,
    val victories: Int
)

class GameCloudRepository(context: Context) {

    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(
        context.applicationContext.getString(R.string.firestore_database_id)
    )

    private fun requireUserId(): String =
        Firebase.auth.currentUser?.uid
            ?: throw IllegalStateException("No authenticated user session")

    private fun saveDocRef(uid: String) =
        db.collection("users").document(uid).collection("gameData").document("save")

    private fun settingsDocRef(uid: String) =
        db.collection("users").document(uid).collection("gameData").document("settings")

    private fun runsColRef(uid: String) =
        db.collection("users").document(uid).collection("runs")

    suspend fun loadBootstrapData(): Result<CloudBootstrapData> = runCatching {
        val uid = requireUserId()
        val saveSnap = saveDocRef(uid).get().await()
        val settingsSnap = settingsDocRef(uid).get().await()
        val runsSnap = runsColRef(uid)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(50)
            .get()
            .await()

        val saveJson = if (saveSnap.exists()) {
            saveSnap.toGameSave()?.toGameJson()?.toString()
        } else {
            null
        }
        val settingsJson = if (settingsSnap.exists()) {
            settingsSnap.toObject(GameSettings::class.java)?.toGameJson()?.toString()
        } else {
            null
        }

        val runs = runsSnap.documents.mapNotNull { it.toObject(MissionRun::class.java) }
        CloudBootstrapData(
            saveJson = saveJson,
            settingsJson = settingsJson,
            totalRuns = runs.size,
            bestFloor = runs.maxOfOrNull { it.floorReached } ?: 0,
            victories = runs.count { it.outcome == "victory" }
        )
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.GET, "users/${Firebase.auth.currentUser?.uid}/gameData")
    }

    suspend fun saveProgress(save: GameSave): Result<Unit> = runCatching {
        val uid = requireUserId()
        val ref = saveDocRef(uid)
        val fields = save.toWriteFields()
        db.runTransaction { tx ->
            val snap = tx.get(ref)
            if (!snap.exists()) {
                tx.set(
                    ref,
                    fields + mapOf(
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            } else {
                tx.update(ref, fields + mapOf("updatedAt" to FieldValue.serverTimestamp()))
            }
        }.await()
        Unit
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.WRITE, "users/${Firebase.auth.currentUser?.uid}/gameData/save")
    }

    suspend fun clearProgress(): Result<Unit> = runCatching {
        val uid = requireUserId()
        saveDocRef(uid).delete().await()
        Unit
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.DELETE, "users/${Firebase.auth.currentUser?.uid}/gameData/save")
    }

    suspend fun saveSettings(settings: GameSettings): Result<Unit> = runCatching {
        val uid = requireUserId()
        val ref = settingsDocRef(uid)
        val fields = settings.toWriteFields()
        db.runTransaction { tx ->
            val snap = tx.get(ref)
            if (!snap.exists()) {
                tx.set(
                    ref,
                    fields + mapOf(
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            } else {
                tx.update(ref, fields + mapOf("updatedAt" to FieldValue.serverTimestamp()))
            }
        }.await()
        Unit
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.WRITE, "users/${Firebase.auth.currentUser?.uid}/gameData/settings")
    }

    suspend fun logMissionRun(run: MissionRun): Result<String> = runCatching {
        val uid = requireUserId()
        val docRef = runsColRef(uid).document()
        val payload = run.toWriteFields() + mapOf("createdAt" to FieldValue.serverTimestamp())
        docRef.set(payload).await()
        docRef.id
    }.onFailure { err ->
        if (err is CancellationException) throw err
        logFirestoreError(err, OperationType.CREATE, "users/${Firebase.auth.currentUser?.uid}/runs")
    }
}

private fun com.google.firebase.firestore.DocumentSnapshot.toGameSave(): GameSave? {
    if (!exists()) return null
    val rawAmmo = (get("ammo") as? List<*>)?.mapNotNull { entry ->
        val map = entry as? Map<*, *> ?: return@mapNotNull null
        AmmoSlot(
            mag = (map["mag"] as? Number)?.toInt() ?: 0,
            res = (map["res"] as? Number)?.toInt() ?: 0
        )
    }.orEmpty()
    val safeAmmo = if (rawAmmo.size == 3) rawAmmo else listOf(AmmoSlot(30, 150), AmmoSlot(40, 200), AmmoSlot(12, 60))
    return GameSave(
        floor = (get("floor") as? Number)?.toInt() ?: 1,
        x = (get("x") as? Number)?.toDouble() ?: 0.0,
        y = (get("y") as? Number)?.toDouble() ?: 0.0,
        z = (get("z") as? Number)?.toDouble() ?: 8.0,
        yaw = (get("yaw") as? Number)?.toDouble() ?: 0.0,
        hp = (get("hp") as? Number)?.toDouble() ?: 100.0,
        inBuilding = getBoolean("inBuilding") ?: true,
        missionActive = getBoolean("missionActive") ?: true,
        curWeaponIndex = (get("curWeaponIndex") as? Number)?.toInt() ?: 0,
        grenades = (get("grenades") as? Number)?.toInt() ?: 3,
        smokes = (get("smokes") as? Number)?.toInt() ?: 2,
        ammo = safeAmmo,
        elapsedSec = (get("elapsedSec") as? Number)?.toDouble() ?: 0.0,
        kills = (get("kills") as? Number)?.toInt() ?: 0,
        headshots = (get("headshots") as? Number)?.toInt() ?: 0,
        shots = (get("shots") as? Number)?.toInt() ?: 0,
        hits = (get("hits") as? Number)?.toInt() ?: 0
    )
}
