#pragma once
#include "Lp.h"
#include <Filter.h>  // systeem: blijft buiten (lib/gedeeld is niet bedoeld)
namespace v {
class Base { public: virtual void tick(int n) = 0; };
class B : public Base {};
}
