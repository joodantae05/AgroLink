#pragma once
#include <Wire.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>

// Sans ecran detecte, les appels d'affichage deviennent inoffensifs et les mesures continuent.
class OptionalLcd {
 public:
  bool ready() const {
    return ready_;
  }

  int init() {
    // La bibliotheque detecte et configure l'ecran ; ready_ protege ensuite tous les appels d'affichage.
    Wire.begin(D3, D1);
    int status = device_.begin(20, 4);
    Wire.begin(D3, D1);
    ready_ = status == 0;
    return status;
  }

  void backlight() {
    if (ready_) device_.backlight();
  }

  void clear() {
    if (ready_) device_.clear();
  }

  void setCursor(uint8_t column, uint8_t row) {
    if (ready_) device_.setCursor(column, row);
  }

  template <typename T>
  void print(T value) {
    // Le montage peut continuer a mesurer meme si le LCD n'est pas branche.
    if (ready_) device_.print(value);
  }

  template <typename T>
  void print(T value, int digits) {
    if (ready_) device_.print(value, digits);
  }

 private:
  hd44780_I2Cexp device_;
  bool ready_ = false;
};
