import base64
import json
import sys
import traceback

import cv2
import numpy as np

from face_engine import align_face_5point


def main():
    request = json.load(sys.stdin)
    samples = request.get("samples")

    if not isinstance(samples, list) or not samples:
        raise ValueError("At least one alignment sample is required.")

    if len(samples) > 32:
        raise ValueError("Maximum batch size is 32 samples.")

    aligned_rgb = []

    for index, sample in enumerate(samples):
        encoded = sample.get("image_base64")
        landmarks = sample.get("landmarks")

        if not isinstance(encoded, str) or not encoded:
            raise ValueError(f"Sample {index}: missing image data.")

        if not isinstance(landmarks, list) or len(landmarks) != 5:
            raise ValueError(f"Sample {index}: exactly five landmarks required.")

        points = np.asarray(
            [[point["x"], point["y"]] for point in landmarks],
            dtype=np.float32,
        )

        if points.shape != (5, 2) or not np.isfinite(points).all():
            raise ValueError(f"Sample {index}: invalid landmark coordinates.")

        image_bytes = base64.b64decode(encoded, validate=True)

        frame = cv2.imdecode(
            np.frombuffer(image_bytes, dtype=np.uint8),
            cv2.IMREAD_COLOR,
        )

        if frame is None:
            raise ValueError(f"Sample {index}: image decoding failed.")

        # Canonical alignment: the existing Python/OpenCV implementation.
        aligned_bgr = align_face_5point(
            frame,
            points,
            output_size=112,
        )

        if (
            aligned_bgr is None
            or aligned_bgr.shape != (112, 112, 3)
            or aligned_bgr.dtype != np.uint8
        ):
            raise ValueError(f"Sample {index}: invalid aligned image.")

        aligned = cv2.cvtColor(aligned_bgr, cv2.COLOR_BGR2RGB)

        aligned_rgb.append(
            base64.b64encode(aligned.tobytes()).decode("ascii")
        )

    sys.stdout.write(json.dumps({"aligned_rgb": aligned_rgb}))
    sys.stdout.flush()


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)
