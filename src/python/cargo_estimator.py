import json
import sys


def estimate(payload):
    item_name = (payload.get("item_name") or "").lower()
    quantity = max(int(payload.get("quantity") or 1), 1)

    presets = {
        "sofa": {"weight_kg": 45, "length_cm": 210, "width_cm": 90, "height_cm": 95},
        "fridge": {"weight_kg": 70, "length_cm": 75, "width_cm": 70, "height_cm": 180},
        "cement": {"weight_kg": 50, "length_cm": 50, "width_cm": 40, "height_cm": 12},
        "tv": {"weight_kg": 18, "length_cm": 120, "width_cm": 20, "height_cm": 80},
    }

    selected = {"weight_kg": 25, "length_cm": 100, "width_cm": 60, "height_cm": 60}
    for key, preset in presets.items():
        if key in item_name:
            selected = preset
            break

    weight = selected["weight_kg"] * quantity
    length = selected["length_cm"]
    width = selected["width_cm"]
    height = selected["height_cm"]
    volume = (length / 100.0) * (width / 100.0) * (height / 100.0) * quantity

    return {
        "estimated_weight_kg": round(weight, 2),
        "estimated_length_cm": round(length, 2),
        "estimated_width_cm": round(width, 2),
        "estimated_height_cm": round(height, 2),
        "estimated_volume_m3": round(volume, 3),
        "confidence_score": 0.62,
        "model_version": "heuristic-v1",
    }


if __name__ == "__main__":
    body = sys.stdin.read() or "{}"
    payload = json.loads(body)
    print(json.dumps(estimate(payload)))
