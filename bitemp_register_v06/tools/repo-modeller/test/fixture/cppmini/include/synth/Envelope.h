#pragma once
#include "Module.h"
#include "../../third_party/lib/Ring.h"

namespace synth {
namespace runtime {

inline bool isCv(std::string_view p, std::string_view n) { return p == n; }
inline bool anders(std::string_view p, std::string_view n) { return p == n; }

/** Een envelope met een gate-ingang. */
class Envelope : public Module {
public:
    static constexpr const char* kTypeId = "tp_env";
    void setControl(std::string_view controlId, ControlValue value) override;
    PortKind inputPortKind(std::string_view portId) const override {
        return (portId == "gate" || portId == "trig") ? PortKind::Gate : PortKind::None;
    }
    PortKind outputPortKind(std::string_view portId) const override {
        if (portId == "out") return PortKind::Cv;
        return PortKind::None;
    }
    void writeCvPort(std::string_view portId, float v) {
        if (portId == "gate") level_ = v;
        else if (isCv(portId, "rate")) rate_ = v;   // hulpfunctie: rate en rate_cv
        else if (anders(portId, "x")) rate_ = 0;    // hulpfunctie die de catalogus niet kent
    }
    static void registerFactory();
#ifdef MET_LUS
    bool lus_ = false;
#endif
private:
    float level_ = 0.0f, rate_{1.0f};
    Module* bron_ = nullptr;
    struct Stap { int n; };
};

template <typename T, int N = 4>
struct Buffer { T data[N]; };

/** Een variant met een eigen typeId; erft poorten en controls van Envelope. */
class Adsr : public Envelope {
public:
    static constexpr const char* kTypeId = "tp_adsr";
    Buffer<float> buf_;
};

}  // namespace runtime
}  // namespace synth
