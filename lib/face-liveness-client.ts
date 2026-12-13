"use client"

import type { FaceLandmarker } from "@mediapipe/tasks-vision"

type Point = { x: number; y: number }
type FaceBox = { x: number; y: number; width: number; height: number }

export type BlinkEvidence = {
  blinkDetected: boolean
  eyeAspectRatio: number | null
  status: "PENDING" | "BLINK_DETECTED"
}

type Challenge = {
  box: FaceBox
  phase: "OPEN" | "CLOSED"
  closedAt: number
  blinkDetected: boolean
  lastSeen: number
}

let landmarkerPromise: Promise<FaceLandmarker> | null = null
const challenges = new Map<string, Challenge>()

async function getLandmarker(): Promise<FaceLandmarker> {
  if (typeof window === "undefined") {
    throw new Error("Face liveness is browser-only.")
  }

  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { FaceLandmarker, FilesetResolver } =
        await import("@mediapipe/tasks-vision")

      const files = await FilesetResolver.forVisionTasks("/mediapipe/wasm")

      return FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/models/face_landmarker.task" },
        runningMode: "VIDEO",
        numFaces: 4,
        minFaceDetectionConfidence: 0.6,
        minFacePresenceConfidence: 0.6,
        minTrackingConfidence: 0.6,
        outputFaceBlendshapes: false,
      })
    })()
  }

  try {
    return await landmarkerPromise
  } catch (error) {
    landmarkerPromise = null
    throw error
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function eyeRatio(
  points: Point[],
  indices: [number, number, number, number, number, number]
): number {
  const [a, b, c, d, e, f] = indices.map((i) => points[i])
  const horizontal = distance(a, d)
  if (horizontal < 1e-6) return 1
  return (distance(b, f) + distance(c, e)) / (2 * horizontal)
}

function getEyeAspectRatio(points: Point[]): number | null {
  if (points.length < 468) return null

  // MediaPipe Face Mesh eye contours; both eyes must support the observation.
  const left = eyeRatio(points, [33, 160, 158, 133, 153, 144])
  const right = eyeRatio(points, [362, 385, 387, 263, 373, 380])

  if (!Number.isFinite(left) || !Number.isFinite(right)) return null
  return (left + right) / 2
}

function boxDistance(a: FaceBox, b: FaceBox): number {
  const ax = a.x + a.width / 2
  const ay = a.y + a.height / 2
  const bx = b.x + b.width / 2
  const by = b.y + b.height / 2
  return Math.hypot(ax - bx, ay - by)
}

export async function observeFaceLiveness(
  video: HTMLVideoElement,
  detections: Array<{ bbox: FaceBox; trackId?: string }>,
  timestamp = performance.now()
): Promise<BlinkEvidence[]> {
  const pending = (): BlinkEvidence => ({
    blinkDetected: false,
    eyeAspectRatio: null,
    status: "PENDING",
  })

  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return detections.map(pending)
  }

  const landmarker = await getLandmarker()
  const result = landmarker.detectForVideo(video, timestamp)
  const landmarks = result.faceLandmarks

  const normalizedBoxes = landmarks.map((points) => {
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    return {
      x: Math.min(...xs) * video.videoWidth,
      y: Math.min(...ys) * video.videoHeight,
      width: (Math.max(...xs) - Math.min(...xs)) * video.videoWidth,
      height: (Math.max(...ys) - Math.min(...ys)) * video.videoHeight,
    }
  })

  const used = new Set<number>()
  const now = timestamp

  for (const [key, challenge] of challenges) {
    if (now - challenge.lastSeen > 2500) challenges.delete(key)
  }

  return detections.map((detection, index) => {
    const box = detection.bbox
    let chosen = -1
    let best = Number.POSITIVE_INFINITY

    normalizedBoxes.forEach((candidate, candidateIndex) => {
      if (used.has(candidateIndex)) return
      const score = boxDistance(box, candidate)
      if (score < best) {
        best = score
        chosen = candidateIndex
      }
    })

    if (chosen < 0 || best > Math.max(box.width, box.height) * 0.65) {
      return pending()
    }

    used.add(chosen)
    const points = landmarks[chosen].map((p) => ({ x: p.x, y: p.y }))
    const ear = getEyeAspectRatio(points)
    if (ear === null) return pending()

    const key = detections[index].trackId ?? `frame-${index}`
    let challenge = challenges.get(key)

    if (!challenge || boxDistance(challenge.box, box) > Math.max(box.width, box.height) * 0.35) {
      challenge = {
        box: { ...box },
        phase: "OPEN",
        closedAt: 0,
        blinkDetected: false,
        lastSeen: now,
      }
      challenges.set(key, challenge)
    }

    challenge.box = { ...box }
    challenge.lastSeen = now

    // Conservative EAR thresholds; these require real camera validation.
    if (!challenge.blinkDetected && ear < 0.17 && challenge.phase === "OPEN") {
      challenge.phase = "CLOSED"
      challenge.closedAt = now
    } else if (
      challenge.phase === "CLOSED" &&
      ear > 0.22 &&
      now - challenge.closedAt >= 60 &&
      now - challenge.closedAt <= 900
    ) {
      challenge.blinkDetected = true
      challenge.phase = "OPEN"
    } else if (
      challenge.phase === "CLOSED" &&
      now - challenge.closedAt > 900
    ) {
      challenge.phase = "OPEN"
    }

    return {
      blinkDetected: challenge.blinkDetected,
      eyeAspectRatio: ear,
      status: challenge.blinkDetected ? "BLINK_DETECTED" : "PENDING",
    }
  })
}

export function resetFaceLiveness(): void {
  challenges.clear()
}

export async function closeFaceLiveness(): Promise<void> {
  challenges.clear()
  if (landmarkerPromise) {
    const instance = await landmarkerPromise.catch(() => null)
    instance?.close()
    landmarkerPromise = null
  }
}