#pragma once
/** @file Module.h — de abstracte basis van alle modules (proefrepo voor de C++-lezer). */
#include <string_view>
#include <variant>

namespace synth::runtime {

using ControlValue = std::variant<float, bool, int>;

/** Alleen pure virtuele methoden: een interface. */
class IKlok { public: virtual int nu() const = 0; };

/** @brief Abstracte basis. */
class Module {
public:
    enum class PortKind { None, Audio, Cv, Gate };
    virtual ~Module() = default;
    virtual void setControl(std::string_view controlId, ControlValue value) = 0;
    virtual PortKind inputPortKind(std::string_view) const { return PortKind::None; }
    std::string_view id() const { return id_; }
protected:
    std::string_view id_;
};

}  // namespace synth::runtime
