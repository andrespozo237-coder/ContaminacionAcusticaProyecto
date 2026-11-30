"""
Entrenamiento offline del clasificador ML de atención visual (Sprint 3 - ACT-12).
Dataset: Students Attention Detection Dataset V3 (Mendeley Data, doi:10.17632/smzggbnkd2.3).
Extrae exclusivamente rasgos geométricos invariantes a resolución compatibles con MediaPipe Face Landmarker.
"""

import json
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "attention_detection_dataset_v3.csv"
MODEL_OUT = BASE_DIR.parent / "public" / "models" / "modelo_atencion.json"
METRICS_OUT = BASE_DIR / "metricas_modelo.json"

FEATURE_NAMES = [
    "face_present",
    "no_of_face",
    "gaze_on_screen",
    "pose_forward",
    "pose_side",
    "pose_down",
    "gaze_center",
    "eye_span_ratio",
    "nose_offset_x",
    "nose_offset_y",
    "eye_tilt",
    "mouth_offset_x",
    "pupil_offset_x",
    "pupil_offset_y",
]


def extraer_rasgos(df: pd.DataFrame) -> pd.DataFrame:
    face_present = pd.to_numeric(df["face_present"], errors="coerce").fillna(0.0).clip(0, 1)
    no_of_face = pd.to_numeric(df["no_of_face"], errors="coerce").fillna(0.0).clip(0, 2)
    gaze_on_screen = pd.to_numeric(df["gaze_on_screen"], errors="coerce").fillna(0.0).clip(0, 1)

    head_pose = df["head_pose"].astype(str).str.strip().str.lower()
    gaze_dir = df["gaze_direction"].astype(str).str.strip().str.lower()

    pose_forward = (head_pose == "forward").astype(float)
    pose_side = head_pose.isin(["left", "right"]).astype(float)
    pose_down = (head_pose == "down").astype(float)
    gaze_center = (gaze_dir == "center").astype(float)

    fw = pd.to_numeric(df["face_w"], errors="coerce").fillna(0.0)
    fh = pd.to_numeric(df["face_h"], errors="coerce").fillna(0.0)
    safe_fw = np.where(fw > 1e-3, fw, 1.0)
    safe_fh = np.where(fh > 1e-3, fh, 1.0)
    has_box = (fw > 1e-3) & (fh > 1e-3)

    lex = pd.to_numeric(df["left_eye_x"], errors="coerce").fillna(0.0)
    ley = pd.to_numeric(df["left_eye_y"], errors="coerce").fillna(0.0)
    rex = pd.to_numeric(df["right_eye_x"], errors="coerce").fillna(0.0)
    rey = pd.to_numeric(df["right_eye_y"], errors="coerce").fillna(0.0)
    nx = pd.to_numeric(df["nose_tip_x"], errors="coerce").fillna(0.0)
    ny = pd.to_numeric(df["nose_tip_y"], errors="coerce").fillna(0.0)
    mx = pd.to_numeric(df["mouth_x"], errors="coerce").fillna(0.0)
    plx = pd.to_numeric(df["pupil_left_x"], errors="coerce").fillna(0.0)
    ply = pd.to_numeric(df["pupil_left_y"], errors="coerce").fillna(0.0)
    prx = pd.to_numeric(df["pupil_right_x"], errors="coerce").fillna(0.0)
    pry = pd.to_numeric(df["pupil_right_y"], errors="coerce").fillna(0.0)

    mid_eye_x = (lex + rex) / 2.0
    mid_eye_y = (ley + rey) / 2.0
    eye_dx = np.abs(rex - lex)

    eye_span_ratio = np.where(has_box, eye_dx / safe_fw, 0.0)
    nose_offset_x = np.where(has_box, (nx - mid_eye_x) / safe_fw, 0.0)
    nose_offset_y = np.where(has_box, (ny - mid_eye_y) / safe_fh, 0.0)
    eye_tilt = np.where(has_box & (eye_dx > 1e-3), (rey - ley) / np.where(eye_dx > 1e-3, eye_dx, 1.0), 0.0)
    mouth_offset_x = np.where(has_box, (mx - mid_eye_x) / safe_fw, 0.0)

    has_pupil = has_box & ((plx > 0) | (prx > 0))
    pupil_offset_x = np.where(has_pupil, ((plx - lex) + (prx - rex)) / (2.0 * safe_fw), 0.0)
    pupil_offset_y = np.where(has_pupil, ((ply - ley) + (pry - rey)) / (2.0 * safe_fh), 0.0)

    X = pd.DataFrame({
        "face_present": face_present,
        "no_of_face": no_of_face,
        "gaze_on_screen": gaze_on_screen,
        "pose_forward": pose_forward,
        "pose_side": pose_side,
        "pose_down": pose_down,
        "gaze_center": gaze_center,
        "eye_span_ratio": np.clip(eye_span_ratio, 0.0, 2.0),
        "nose_offset_x": np.clip(nose_offset_x, -1.0, 1.0),
        "nose_offset_y": np.clip(nose_offset_y, -1.0, 1.0),
        "eye_tilt": np.clip(eye_tilt, -1.0, 1.0),
        "mouth_offset_x": np.clip(mouth_offset_x, -1.0, 1.0),
        "pupil_offset_x": np.clip(pupil_offset_x, -1.0, 1.0),
        "pupil_offset_y": np.clip(pupil_offset_y, -1.0, 1.0),
    })
    return X[FEATURE_NAMES]


def serializar_arbol(tree) -> dict:
    t = tree.tree_
    nodos = []
    for i in range(t.node_count):
        if t.children_left[i] == -1:
            counts = t.value[i][0]
            total = float(counts.sum()) or 1.0
            prob_distraido = round(float(counts[1] / total), 4)
            nodos.append({"p": prob_distraido})
        else:
            nodos.append({
                "f": int(t.feature[i]),
                "t": round(float(t.threshold[i]), 5),
                "l": int(t.children_left[i]),
                "r": int(t.children_right[i]),
            })
    return nodos


def main():
    df = pd.read_csv(DATA_PATH)
    X = extraer_rasgos(df)
    y = pd.to_numeric(df["label"], errors="coerce").fillna(1).astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )

    modelos = {
        "LogisticRegression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, random_state=42)),
        ]),
        "MLPClassifier": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", MLPClassifier(hidden_layer_sizes=(32, 16), max_iter=300, random_state=42)),
        ]),
        "RandomForestClassifier": RandomForestClassifier(
            n_estimators=25, max_depth=8, min_samples_leaf=5, random_state=42
        ),
    }

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    comparativa = {}
    for nombre, modelo in modelos.items():
        cv_f1 = cross_val_score(modelo, X_train, y_train, cv=cv, scoring="f1")
        modelo.fit(X_train, y_train)
        pred = modelo.predict(X_test)
        comparativa[nombre] = {
            "cv_f1_mean": round(float(cv_f1.mean()), 4),
            "cv_f1_std": round(float(cv_f1.std()), 4),
            "test_accuracy": round(float(accuracy_score(y_test, pred)), 4),
            "test_precision": round(float(precision_score(y_test, pred)), 4),
            "test_recall": round(float(recall_score(y_test, pred)), 4),
            "test_f1": round(float(f1_score(y_test, pred)), 4),
            "confusion_matrix": confusion_matrix(y_test, pred).tolist(),
        }
        print(f"\n=== {nombre} ===")
        print(json.dumps(comparativa[nombre], indent=2))

    rf = modelos["RandomForestClassifier"]
    pred_rf = rf.predict(X_test)
    print("\nReporte detallado RandomForestClassifier:")
    print(classification_report(y_test, pred_rf, target_names=["Atento (0)", "Distraído (1)"]))

    importancias = {
        FEATURE_NAMES[i]: round(float(v), 4)
        for i, v in enumerate(rf.feature_importances_)
    }

    MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
    export_payload = {
        "modelo": "RandomForestClassifier",
        "version": "1.0.0",
        "dataset": {
            "nombre": "Students Attention Detection Dataset (Mendeley Data V3)",
            "doi": "10.17632/smzggbnkd2.3",
            "total_registros": int(len(df)),
            "train_registros": int(len(X_train)),
            "test_registros": int(len(X_test)),
        },
        "clases": {"0": "Atento", "1": "Distraído"},
        "umbral_distraido": 0.5,
        "features": FEATURE_NAMES,
        "metricas_test": comparativa["RandomForestClassifier"],
        "trees": [serializar_arbol(est) for est in rf.estimators_],
    }

    with open(MODEL_OUT, "w", encoding="utf-8") as f:
        json.dump(export_payload, f, separators=(",", ":"), ensure_ascii=False)

    resumen = {
        "dataset": export_payload["dataset"],
        "modelo_seleccionado": "RandomForestClassifier",
        "features": FEATURE_NAMES,
        "importancia_features": dict(sorted(importancias.items(), key=lambda kv: -kv[1])),
        "comparativa_modelos": comparativa,
        "archivo_exportado": "public/models/modelo_atencion.json",
        "tamano_bytes": MODEL_OUT.stat().st_size,
    }
    with open(METRICS_OUT, "w", encoding="utf-8") as f:
        json.dump(resumen, f, indent=2, ensure_ascii=False)

    print(f"\nModelo exportado: {MODEL_OUT} ({MODEL_OUT.stat().st_size} bytes)")
    print(f"Métricas guardadas: {METRICS_OUT}")


if __name__ == "__main__":
    main()
