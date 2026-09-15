"""
train_baseline.py -- Module 3 ML Baseline Bootstrap
=====================================================
Senior ML Engineering baseline for the CDSS cognitive-screening pipeline.

Generates:
  * saved_models/questionnaire_model.pkl      - RFC on MMSE/MoCA tabular features
  * saved_models/questionnaire_explainer.pkl  - SHAP TreeExplainer for the above
  * saved_models/speech_model.pkl             - Lightweight acoustic risk classifier

Run:
    python ai-service/ml/train_baseline.py
"""

from __future__ import annotations

import sys as _sys

# Force UTF-8 output on Windows terminals (cp1252 can't encode CJK path chars).
if hasattr(_sys.stdout, "reconfigure"):
    _sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(_sys.stderr, "reconfigure"):
    _sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import os
import sys
import time
import warnings
from pathlib import Path

import numpy as np

# ── Optional heavy imports with graceful messaging ─────────────────────────────
try:
    from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
    from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
    from sklearn.preprocessing import StandardScaler
    from sklearn.pipeline import Pipeline
    from sklearn.metrics import (
        classification_report,
        balanced_accuracy_score,
    )
    import joblib
except ImportError as e:
    sys.exit(
        f"[FATAL] scikit-learn / joblib not installed: {e}\n"
        "  Install with: pip install scikit-learn joblib"
    )

try:
    import shap
    _SHAP_AVAILABLE = True
except ImportError:
    _SHAP_AVAILABLE = False
    warnings.warn(
        "[WARN] shap not installed — explainer artifact will be skipped.\n"
        "  Install with: pip install shap",
        UserWarning,
        stacklevel=2,
    )

# ── Paths ──────────────────────────────────────────────────────────────────────
_SCRIPT_DIR   = Path(__file__).resolve().parent          # ai-service/ml/
_SERVICE_ROOT = _SCRIPT_DIR.parent                       # ai-service/
_MODELS_DIR   = _SERVICE_ROOT / "saved_models"

# ── Reproducibility ────────────────────────────────────────────────────────────
RNG_SEED = 42
rng = np.random.default_rng(RNG_SEED)


# ══════════════════════════════════════════════════════════════════════════════
# 1.  TABULAR (QUESTIONNAIRE) DATASET SYNTHESIS
# ══════════════════════════════════════════════════════════════════════════════

def _synthesize_questionnaire_dataset(n_samples: int = 1_000) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """
    Synthesise a clinically-grounded MMSE/MoCA-inspired tabular dataset.

    Feature ranges follow standard clinical scoring bands:
        orientation_score : 0-5   (MMSE orientation sub-scale)
        registration_score: 0-3   (MMSE registration)
        attention_score   : 0-5   (serial-7s / attention sub-scale)
        recall_score      : 0-3   (MMSE delayed recall)
        language_score    : 0-9   (MMSE language + visuospatial)
        age               : 50-90 (typical screening population)

    Label encoding (Cognitive Risk Class):
        0 = Normal     (total MMSE-proxy >= 24, relatively young)
        1 = MCI        (total 18-23)
        2 = High Risk  (total < 18, or very old with low sub-scores)
    """
    feature_names = [
        "orientation_score",
        "registration_score",
        "attention_score",
        "recall_score",
        "language_score",
        "age",
    ]

    # Per-class generative parameters: {feature: (mean, std, lo, hi)}
    class_params = {
        0: {  # Normal
            "orientation_score":  (4.5, 0.6,  0, 5),
            "registration_score": (2.8, 0.4,  0, 3),
            "attention_score":    (4.2, 0.8,  0, 5),
            "recall_score":       (2.6, 0.6,  0, 3),
            "language_score":     (8.1, 0.9,  0, 9),
            "age":                (62,  7.0, 50, 90),
        },
        1: {  # MCI Suspect
            "orientation_score":  (3.2, 0.9,  0, 5),
            "registration_score": (2.0, 0.7,  0, 3),
            "attention_score":    (2.8, 1.0,  0, 5),
            "recall_score":       (1.4, 0.7,  0, 3),
            "language_score":     (6.2, 1.4,  0, 9),
            "age":                (71,  8.0, 50, 90),
        },
        2: {  # High Risk
            "orientation_score":  (1.5, 1.0,  0, 5),
            "registration_score": (0.9, 0.8,  0, 3),
            "attention_score":    (1.2, 1.0,  0, 5),
            "recall_score":       (0.5, 0.6,  0, 3),
            "language_score":     (3.5, 1.8,  0, 9),
            "age":                (79,  6.5, 50, 90),
        },
    }

    # Realistic clinical class prevalence
    class_counts = {0: 500, 1: 330, 2: 170}

    rows, labels = [], []
    for cls, params in class_params.items():
        n = class_counts[cls]
        block = np.column_stack([
            np.clip(
                rng.normal(v[0], v[1], n),
                v[2], v[3]
            ).round(2 if feat == "age" else 0)
            for feat, v in params.items()
        ])
        rows.append(block)
        labels.extend([cls] * n)

    X = np.vstack(rows).astype(np.float32)
    y = np.array(labels, dtype=np.int32)

    # Shuffle
    idx = rng.permutation(len(y))
    return X[idx], y[idx], feature_names


# ══════════════════════════════════════════════════════════════════════════════
# 2.  QUESTIONNAIRE MODEL TRAINING
# ══════════════════════════════════════════════════════════════════════════════

def train_questionnaire_model(
    X: np.ndarray,
    y: np.ndarray,
    feature_names: list[str],
) -> tuple[RandomForestClassifier, object | None]:
    """Train a RandomForestClassifier and fit a SHAP TreeExplainer."""
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RNG_SEED
    )

    clf = RandomForestClassifier(
        n_estimators=300,
        max_depth=10,
        min_samples_leaf=4,
        max_features="sqrt",
        class_weight="balanced",
        random_state=RNG_SEED,
        n_jobs=-1,
    )
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    bal_acc = balanced_accuracy_score(y_test, y_pred)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RNG_SEED)
    cv_scores = cross_val_score(clf, X, y, cv=cv, scoring="balanced_accuracy", n_jobs=-1)

    _log_section("Questionnaire Model -- Evaluation")
    print(f"  Test Balanced Accuracy : {bal_acc:.4f}")
    print(f"  5-Fold CV (mean +/- std) : {cv_scores.mean():.4f} +/- {cv_scores.std():.4f}")
    print()
    print("  Classification Report (test set):")
    print(classification_report(
        y_test, y_pred,
        target_names=["Normal", "MCI Suspect", "High Risk"],
        zero_division=0,
    ))
    print("  Feature Importances:")
    for fname, imp in sorted(
        zip(feature_names, clf.feature_importances_),
        key=lambda x: -x[1]
    ):
        bar = "#" * int(imp * 40)
        print(f"    {fname:<22} {imp:.4f}  {bar}")

    # SHAP Explainer
    explainer = None
    if _SHAP_AVAILABLE:
        _log_section("Fitting SHAP TreeExplainer")
        explainer = shap.TreeExplainer(clf)
        shap_vals = explainer.shap_values(X_train[:10])
        n_outputs = len(shap_vals) if isinstance(shap_vals, list) else 1
        print(f"  SHAP explainer verified -- {n_outputs} output class(es).")
    else:
        print("[SKIP] SHAP explainer skipped (shap not installed).")

    return clf, explainer


# ══════════════════════════════════════════════════════════════════════════════
# 3.  ACOUSTIC FEATURE DATASET SYNTHESIS
# ══════════════════════════════════════════════════════════════════════════════

def _synthesize_acoustic_dataset(n_samples: int = 1_000) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """
    Synthesise clinically-inspired acoustic / speech features.

    Features (proxy for dysarthria / cognitive speech markers):
        mfcc_mean_1..13  : 13 MFCC coefficient means
        zero_crossing_rate
        spectral_centroid : normalised to [0, 1]
        pause_ratio       : fraction of utterance that is silence
        jitter            : cycle-to-cycle F0 variation (%)
    """
    feature_names = (
        [f"mfcc_mean_{i+1}" for i in range(13)]
        + ["zero_crossing_rate", "spectral_centroid", "pause_ratio", "jitter"]
    )

    class_acoustic = {
        0: {   # Normal speech
            "mfcc_bias":   rng.normal(0,   2,  13),
            "mfcc_std":    rng.uniform(3,  6,  13),
            "zcr":         (0.12, 0.03),
            "centroid":    (0.55, 0.08),
            "pause_ratio": (0.15, 0.05),
            "jitter":      (0.8,  0.3),
            "count":       500,
        },
        1: {   # MCI
            "mfcc_bias":   rng.normal(-5,  3,  13),
            "mfcc_std":    rng.uniform(4,  8,  13),
            "zcr":         (0.09, 0.04),
            "centroid":    (0.45, 0.10),
            "pause_ratio": (0.30, 0.08),
            "jitter":      (1.6,  0.5),
            "count":       330,
        },
        2: {   # High Risk
            "mfcc_bias":   rng.normal(-12, 4,  13),
            "mfcc_std":    rng.uniform(5,  10, 13),
            "zcr":         (0.06, 0.04),
            "centroid":    (0.32, 0.10),
            "pause_ratio": (0.50, 0.12),
            "jitter":      (3.2,  0.8),
            "count":       170,
        },
    }

    rows, labels = [], []
    for cls, p in class_acoustic.items():
        n = p["count"]
        mfccs = rng.normal(p["mfcc_bias"], p["mfcc_std"], (n, 13))
        zcr   = np.clip(rng.normal(p["zcr"][0],     p["zcr"][1],     n), 0, 1).reshape(-1, 1)
        cent  = np.clip(rng.normal(p["centroid"][0], p["centroid"][1], n), 0, 1).reshape(-1, 1)
        pause = np.clip(rng.normal(p["pause_ratio"][0], p["pause_ratio"][1], n), 0, 1).reshape(-1, 1)
        jit   = np.clip(rng.normal(p["jitter"][0],  p["jitter"][1],  n), 0, None).reshape(-1, 1)
        block = np.hstack([mfccs, zcr, cent, pause, jit])
        rows.append(block)
        labels.extend([cls] * n)

    X = np.vstack(rows).astype(np.float32)
    y = np.array(labels, dtype=np.int32)
    idx = rng.permutation(len(y))
    return X[idx], y[idx], feature_names


# ══════════════════════════════════════════════════════════════════════════════
# 4.  ACOUSTIC MODEL TRAINING
# ══════════════════════════════════════════════════════════════════════════════

def train_acoustic_model(
    X: np.ndarray,
    y: np.ndarray,
    feature_names: list[str],
) -> Pipeline:
    """
    Train a lightweight acoustic risk classifier.
    Pipeline: StandardScaler -> GradientBoostingClassifier
    """
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RNG_SEED
    )

    class_weight_map = {0: 1.0, 1: 1.5, 2: 3.0}
    sample_weights = np.array([class_weight_map[lbl] for lbl in y_train])

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", GradientBoostingClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.08,
            subsample=0.8,
            random_state=RNG_SEED,
        )),
    ])
    pipe.fit(X_train, y_train, clf__sample_weight=sample_weights)

    y_pred = pipe.predict(X_test)
    bal_acc = balanced_accuracy_score(y_test, y_pred)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RNG_SEED)
    cv_scores = cross_val_score(pipe, X, y, cv=cv, scoring="balanced_accuracy", n_jobs=-1)

    _log_section("Acoustic Model -- Evaluation")
    print(f"  Test Balanced Accuracy : {bal_acc:.4f}")
    print(f"  5-Fold CV (mean +/- std) : {cv_scores.mean():.4f} +/- {cv_scores.std():.4f}")
    print()
    print("  Classification Report (test set):")
    print(classification_report(
        y_test, y_pred,
        target_names=["Normal", "MCI Suspect", "High Risk"],
        zero_division=0,
    ))

    gbc = pipe.named_steps["clf"]
    print("  Top-10 Feature Importances:")
    top_idx = np.argsort(gbc.feature_importances_)[::-1][:10]
    for i in top_idx:
        imp = gbc.feature_importances_[i]
        bar = "#" * int(imp * 40)
        print(f"    {feature_names[i]:<22} {imp:.4f}  {bar}")

    return pipe


# ══════════════════════════════════════════════════════════════════════════════
# 5.  ARTIFACT PERSISTENCE & VERIFICATION
# ══════════════════════════════════════════════════════════════════════════════

def save_artifact(obj: object, path: Path, label: str) -> None:
    """Serialise obj to path using joblib (pickle-compatible, compressed)."""
    joblib.dump(obj, path, compress=3)
    size_kb = path.stat().st_size / 1024
    print(f"  [SAVED]    {label:<34}  {path}  ({size_kb:.1f} KB)")


def verify_artifact(path: Path, label: str) -> bool:
    """Round-trip load and confirm the artifact is not corrupted."""
    try:
        obj = joblib.load(path)
        print(f"  [VERIFIED] {label:<34}  [{type(obj).__name__}]")
        return True
    except Exception as exc:
        print(f"  [FAILED]   {label:<34}  [{exc}]")
        return False


# ══════════════════════════════════════════════════════════════════════════════
# 6.  HELPERS
# ══════════════════════════════════════════════════════════════════════════════

def _log_section(title: str) -> None:
    width = 70
    print()
    print("=" * width)
    print(f"  {title}")
    print("=" * width)


def _log_banner() -> None:
    print("""
+======================================================================+
|      CDSS Module 3 -- ML Baseline Bootstrap (train_baseline.py)      |
|      Cognitive Screening: Questionnaire + Acoustic Risk Models       |
+======================================================================+
""")


# ══════════════════════════════════════════════════════════════════════════════
# 7.  MAIN ENTRY POINT
# ══════════════════════════════════════════════════════════════════════════════

def main() -> None:
    t0 = time.perf_counter()
    _log_banner()

    # Directory setup
    _MODELS_DIR.mkdir(parents=True, exist_ok=True)
    print(f"  Output directory : {_MODELS_DIR}\n")

    # -------------------------------------------------------------------------
    # STEP 1: Questionnaire dataset
    # -------------------------------------------------------------------------
    _log_section("Step 1/4 -- Synthesising Questionnaire Dataset")
    X_q, y_q, feat_q = _synthesize_questionnaire_dataset(n_samples=1_000)
    unique, counts = np.unique(y_q, return_counts=True)
    print(f"  Samples : {len(y_q):,}  |  Features : {X_q.shape[1]}")
    for cls, cnt in zip(unique, counts):
        label = ["Normal", "MCI Suspect", "High Risk"][cls]
        print(f"    Class {cls} ({label:<12}) : {cnt:>4} samples  ({cnt/len(y_q)*100:.1f}%)")

    # -------------------------------------------------------------------------
    # STEP 2: Train questionnaire model + SHAP
    # -------------------------------------------------------------------------
    _log_section("Step 2/4 -- Training Questionnaire Model")
    q_model, q_explainer = train_questionnaire_model(X_q, y_q, feat_q)

    # -------------------------------------------------------------------------
    # STEP 3: Acoustic dataset + model
    # -------------------------------------------------------------------------
    _log_section("Step 3/4 -- Synthesising Acoustic Dataset")
    X_a, y_a, feat_a = _synthesize_acoustic_dataset(n_samples=1_000)
    unique_a, counts_a = np.unique(y_a, return_counts=True)
    print(f"  Samples : {len(y_a):,}  |  Features : {X_a.shape[1]}")
    for cls, cnt in zip(unique_a, counts_a):
        label = ["Normal", "MCI Suspect", "High Risk"][cls]
        print(f"    Class {cls} ({label:<12}) : {cnt:>4} samples  ({cnt/len(y_a)*100:.1f}%)")

    _log_section("Training Acoustic Model")
    a_model = train_acoustic_model(X_a, y_a, feat_a)

    # -------------------------------------------------------------------------
    # STEP 4: Persist artifacts
    # -------------------------------------------------------------------------
    _log_section("Step 4/4 -- Saving Artifacts")

    artifact_paths: dict[str, Path] = {
        "questionnaire_model":     _MODELS_DIR / "questionnaire_model.pkl",
        "questionnaire_explainer": _MODELS_DIR / "questionnaire_explainer.pkl",
        "speech_model":            _MODELS_DIR / "speech_model.pkl",
    }

    save_artifact(q_model, artifact_paths["questionnaire_model"], "questionnaire_model.pkl")

    if q_explainer is not None:
        save_artifact(q_explainer, artifact_paths["questionnaire_explainer"], "questionnaire_explainer.pkl")
    else:
        print("  [SKIPPED]  questionnaire_explainer.pkl  (shap not available)")

    save_artifact(a_model, artifact_paths["speech_model"], "speech_model.pkl")

    # -------------------------------------------------------------------------
    # STEP 5: Verification round-trip
    # -------------------------------------------------------------------------
    _log_section("Artifact Verification (round-trip load)")
    all_ok = True
    all_ok &= verify_artifact(artifact_paths["questionnaire_model"], "questionnaire_model.pkl")

    if q_explainer is not None:
        all_ok &= verify_artifact(artifact_paths["questionnaire_explainer"], "questionnaire_explainer.pkl")

    all_ok &= verify_artifact(artifact_paths["speech_model"], "speech_model.pkl")

    # -------------------------------------------------------------------------
    # Summary
    # -------------------------------------------------------------------------
    elapsed = time.perf_counter() - t0
    _log_section("Bootstrap Complete")
    print(f"  Status   : {'ALL ARTIFACTS OK' if all_ok else 'SOME ARTIFACTS FAILED'}")
    print(f"  Elapsed  : {elapsed:.2f}s")
    print(f"  Models   : {_MODELS_DIR}")
    print()
    print("  Confirmed artifact paths:")
    for name, path in artifact_paths.items():
        exists = path.exists()
        tag = "EXISTS" if exists else "MISSING"
        print(f"    [{tag}] {path}")
    print()

    if not all_ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
