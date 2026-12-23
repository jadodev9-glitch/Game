package com.example.firebase

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import org.json.JSONArray
import org.json.JSONObject

@Keep
@IgnoreExtraProperties
data class AmmoSlot(
    val mag: Int = 0,
    val res: Int = 0
) {
    fun toMap(): Map<String, Any> = mapOf(
        "mag" to mag.coerceIn(0, 200),
        "res" to res.coerceIn(0, 1000)
    )
}

@Keep
@IgnoreExtraProperties
data class GameSave(
    val floor: Int = 1,
    val x: Double = 0.0,
    val y: Double = 0.0,
    val z: Double = 8.0,
    val yaw: Double = 0.0,
    val hp: Double = 100.0,
    val inBuilding: Boolean = true,
    val missionActive: Boolean = true,
    val curWeaponIndex: Int = 0,
    val grenades: Int = 3,
    val smokes: Int = 2,
    val ammo: List<AmmoSlot> = listOf(
        AmmoSlot(30, 150),
        AmmoSlot(40, 200),
        AmmoSlot(12, 60)
    ),
    val elapsedSec: Double = 0.0,
    val kills: Int = 0,
    val headshots: Int = 0,
    val shots: Int = 0,
    val hits: Int = 0,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
) {
    fun toWriteFields(): Map<String, Any> {
        val safeAmmo = (ammo + List(3) { AmmoSlot(0, 0) }).take(3).map { it.toMap() }
        return mapOf(
            "floor" to floor.coerceIn(1, 50),
            "x" to x.coerceIn(-200.0, 200.0),
            "y" to y.coerceIn(-10.0, 250.0),
            "z" to z.coerceIn(-200.0, 200.0),
            "yaw" to yaw.coerceIn(-10000.0, 10000.0),
            "hp" to hp.coerceIn(0.0, 100.0),
            "inBuilding" to inBuilding,
            "missionActive" to missionActive,
            "curWeaponIndex" to curWeaponIndex.coerceIn(0, 2),
            "grenades" to grenades.coerceIn(0, 20),
            "smokes" to smokes.coerceIn(0, 20),
            "ammo" to safeAmmo,
            "elapsedSec" to elapsedSec.coerceIn(0.0, 10000000.0),
            "kills" to kills.coerceIn(0, 100000),
            "headshots" to headshots.coerceIn(0, 100000),
            "shots" to shots.coerceIn(0, 1000000),
            "hits" to hits.coerceIn(0, 1000000)
        )
    }

    fun toGameJson(): JSONObject {
        val ammoArray = JSONArray()
        (ammo + List(3) { AmmoSlot(0, 0) }).take(3).forEach { slot ->
            ammoArray.put(
                JSONObject().apply {
                    put("mag", slot.mag)
                    put("res", slot.res)
                }
            )
        }
        return JSONObject().apply {
            put("floor", floor)
            put("x", x)
            put("y", y)
            put("z", z)
            put("yaw", yaw)
            put("hp", hp)
            put("inBuilding", inBuilding)
            put("missionActive", missionActive)
            put(
                "weapons",
                JSONObject().apply {
                    put("curIndex", curWeaponIndex)
                    put("ammo", ammoArray)
                    put("grenades", grenades)
                    put("smokes", smokes)
                }
            )
            put(
                "stats",
                JSONObject().apply {
                    put("elapsedSec", elapsedSec)
                    put("kills", kills)
                    put("headshots", headshots)
                    put("shots", shots)
                    put("hits", hits)
                }
            )
        }
    }

    companion object {
        fun fromGameJson(rawJson: String): GameSave {
            val obj = JSONObject(rawJson)
            val weapons = obj.optJSONObject("weapons")
            val stats = obj.optJSONObject("stats")
            val rawAmmo = weapons?.optJSONArray("ammo")
            val defaults = listOf(AmmoSlot(30, 150), AmmoSlot(40, 200), AmmoSlot(12, 60))
            val ammoList = (0 until 3).map { i ->
                val item = rawAmmo?.optJSONObject(i)
                if (item != null) {
                    AmmoSlot(
                        mag = item.optInt("mag", defaults[i].mag).coerceIn(0, 200),
                        res = item.optInt("res", defaults[i].res).coerceIn(0, 1000)
                    )
                } else {
                    defaults[i]
                }
            }
            return GameSave(
                floor = obj.optInt("floor", 1).coerceIn(1, 50),
                x = obj.optDouble("x", 0.0).safeFinite(0.0).coerceIn(-200.0, 200.0),
                y = obj.optDouble("y", 0.0).safeFinite(0.0).coerceIn(-10.0, 250.0),
                z = obj.optDouble("z", 8.0).safeFinite(8.0).coerceIn(-200.0, 200.0),
                yaw = obj.optDouble("yaw", 0.0).safeFinite(0.0).coerceIn(-10000.0, 10000.0),
                hp = obj.optDouble("hp", 100.0).safeFinite(100.0).coerceIn(0.0, 100.0),
                inBuilding = obj.optBoolean("inBuilding", true),
                missionActive = obj.optBoolean("missionActive", true),
                curWeaponIndex = (weapons?.optInt("curIndex", 0) ?: 0).coerceIn(0, 2),
                grenades = (weapons?.optInt("grenades", 3) ?: 3).coerceIn(0, 20),
                smokes = (weapons?.optInt("smokes", 2) ?: 2).coerceIn(0, 20),
                ammo = ammoList,
                elapsedSec = (stats?.optDouble("elapsedSec", 0.0) ?: 0.0).safeFinite(0.0).coerceIn(0.0, 10000000.0),
                kills = (stats?.optInt("kills", 0) ?: 0).coerceIn(0, 100000),
                headshots = (stats?.optInt("headshots", 0) ?: 0).coerceIn(0, 100000),
                shots = (stats?.optInt("shots", 0) ?: 0).coerceIn(0, 1000000),
                hits = (stats?.optInt("hits", 0) ?: 0).coerceIn(0, 1000000)
            )
        }
    }
}

@Keep
@IgnoreExtraProperties
data class GameSettings(
    val quality: String = "medium",
    val controls: String = "auto",
    val mouseSens: Double = 1.0,
    val touchSens: Double = 1.2,
    val btnSize: Double = 1.0,
    val volume: Double = 0.75,
    val autoAim: Boolean = false,
    val haptics: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
) {
    fun toWriteFields(): Map<String, Any> {
        val safeQuality = if (quality in VALID_QUALITIES) quality else "medium"
        val safeControls = if (controls in VALID_CONTROLS) controls else "auto"
        return mapOf(
            "quality" to safeQuality,
            "controls" to safeControls,
            "mouseSens" to mouseSens.coerceIn(0.1, 5.0),
            "touchSens" to touchSens.coerceIn(0.1, 5.0),
            "btnSize" to btnSize.coerceIn(0.5, 2.0),
            "volume" to volume.coerceIn(0.0, 1.0),
            "autoAim" to autoAim,
            "haptics" to haptics
        )
    }

    fun toGameJson(): JSONObject = JSONObject().apply {
        put("quality", if (quality in VALID_QUALITIES) quality else "medium")
        put("controls", if (controls in VALID_CONTROLS) controls else "auto")
        put("mouseSens", mouseSens)
        put("touchSens", touchSens)
        put("btnSize", btnSize)
        put("volume", volume)
        put("autoAim", autoAim)
        put("haptics", haptics)
    }

    companion object {
        private val VALID_QUALITIES = setOf("low", "medium", "high")
        private val VALID_CONTROLS = setOf("auto", "touch", "desktop")

        fun fromGameJson(rawJson: String): GameSettings {
            val obj = JSONObject(rawJson)
            val q = obj.optString("quality", "medium")
            val c = obj.optString("controls", "auto")
            return GameSettings(
                quality = if (q in VALID_QUALITIES) q else "medium",
                controls = if (c in VALID_CONTROLS) c else "auto",
                mouseSens = obj.optDouble("mouseSens", 1.0).safeFinite(1.0).coerceIn(0.1, 5.0),
                touchSens = obj.optDouble("touchSens", 1.2).safeFinite(1.2).coerceIn(0.1, 5.0),
                btnSize = obj.optDouble("btnSize", 1.0).safeFinite(1.0).coerceIn(0.5, 2.0),
                volume = obj.optDouble("volume", 0.75).safeFinite(0.75).coerceIn(0.0, 1.0),
                autoAim = obj.optBoolean("autoAim", false),
                haptics = obj.optBoolean("haptics", true)
            )
        }
    }
}

@Keep
@IgnoreExtraProperties
data class MissionRun(
    @DocumentId val id: String = "",
    val floorReached: Int = 1,
    val kills: Int = 0,
    val headshots: Int = 0,
    val shots: Int = 0,
    val hits: Int = 0,
    val accuracy: Int = 0,
    val elapsedSec: Double = 0.0,
    val squadAlive: Int = 3,
    val outcome: String = "failed",
    @ServerTimestamp val createdAt: Timestamp? = null
) {
    fun toWriteFields(): Map<String, Any> {
        val safeOutcome = if (outcome == "victory") "victory" else "failed"
        return mapOf(
            "floorReached" to floorReached.coerceIn(0, 50),
            "kills" to kills.coerceIn(0, 100000),
            "headshots" to headshots.coerceIn(0, 100000),
            "shots" to shots.coerceIn(0, 1000000),
            "hits" to hits.coerceIn(0, 1000000),
            "accuracy" to accuracy.coerceIn(0, 100),
            "elapsedSec" to elapsedSec.coerceIn(0.0, 10000000.0),
            "squadAlive" to squadAlive.coerceIn(0, 3),
            "outcome" to safeOutcome
        )
    }

    fun toSummaryJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("floorReached", floorReached)
        put("kills", kills)
        put("headshots", headshots)
        put("shots", shots)
        put("hits", hits)
        put("accuracy", accuracy)
        put("elapsedSec", elapsedSec)
        put("squadAlive", squadAlive)
        put("outcome", outcome)
    }

    companion object {
        fun fromGameJson(rawJson: String): MissionRun {
            val obj = JSONObject(rawJson)
            val shots = obj.optInt("shots", 0).coerceIn(0, 1000000)
            val hits = obj.optInt("hits", 0).coerceIn(0, 1000000)
            val acc = if (shots > 0) ((hits.toDouble() / shots.toDouble()) * 100.0).toInt().coerceIn(0, 100) else 0
            val out = if (obj.optString("outcome", "failed") == "victory") "victory" else "failed"
            return MissionRun(
                floorReached = obj.optInt("floorReached", 1).coerceIn(0, 50),
                kills = obj.optInt("kills", 0).coerceIn(0, 100000),
                headshots = obj.optInt("headshots", 0).coerceIn(0, 100000),
                shots = shots,
                hits = hits,
                accuracy = acc,
                elapsedSec = obj.optDouble("elapsedSec", 0.0).safeFinite(0.0).coerceIn(0.0, 10000000.0),
                squadAlive = obj.optInt("squadAlive", 3).coerceIn(0, 3),
                outcome = out
            )
        }
    }
}

private fun Double.safeFinite(fallback: Double): Double = if (this.isFinite()) this else fallback
