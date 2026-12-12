#pragma once
#include "Module.h"
#include "../../third_party/lib/Ring.h"

namespace synth {
namespace runtime {

/** Een envelope met een gate-ingang. */
class Envelope : public Module {
public:
    static constexpr const char* kTypeId = "tp_env";
    void setControl(std::string_view controlId, ControlValue value) override;
    PortKind inputPortKind(std::string_view portId) const override {
        return (portId == "gate" || portId == "trig") ? PortKind::Gate : PortKind::None;
    }
    static void registerFactory();
#ifdef MET_LUS
    bool lus_ = false;
#endif
private:
    float level_ = 0.0f, rate_{1.0f};
    struct Stap { int n; };
};

template <typename T, int N = 4>
struct Buffer { T data[N]; };

}  // namespace runtime
}  // namespace synth
