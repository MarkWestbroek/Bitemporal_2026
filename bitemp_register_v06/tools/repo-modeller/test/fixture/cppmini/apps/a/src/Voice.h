#pragma once
#include "Filter.h"
namespace v {
class Base { public: virtual void tick() = 0; };
class A : public Base {};
class AF : public d::Filter {};
}
