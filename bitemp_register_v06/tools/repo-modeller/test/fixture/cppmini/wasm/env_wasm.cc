// Proef voor de tweede bron (stap 7): de tabel van een wasm-wrapper.
struct MmbPort { const char* id; int kind; int x; float buf[1]; };
struct MmbControl { const char* id; float standaard; };
enum { MMB_AUDIO = 0, MMB_CV = 1, MMB_GATE = 2 };
const char* const MMB_TYPE_ID = "tp_env";
MmbPort MMB_INPUTS[] = { { "gate", MMB_GATE, 0, {} }, { "trig", MMB_GATE, 0, {} }, { "rate_cv", MMB_CV, 0, {} } };
MmbPort MMB_OUTPUTS[] = { { "out", MMB_CV, 0, {} }, { "eoc", MMB_GATE, 0, {} } };
MmbControl MMB_CONTROLS[] = { { "attack", 10.0f }, { "release", 300.0f }, { "curve", 0.0f } };
