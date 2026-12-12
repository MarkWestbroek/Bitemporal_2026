#include "synth/Envelope.h"
#include <cstring>

namespace synth::runtime {

void Envelope::setControl(std::string_view controlId, ControlValue value) {
    if (controlId == "attack") { level_ = 1.0f; }
    else if ("release" == controlId) rate_ = 2.0f;
}

void Envelope::registerFactory() {}

static bool gelijk(const char* naam) { return std::strcmp(naam, "x") == 0; }

}  // namespace synth::runtime
