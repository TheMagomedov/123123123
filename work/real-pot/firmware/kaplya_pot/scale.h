#pragma once
#include <Arduino.h>

class BenchScale {
public:
  void begin();
  void poll(uint32_t now);
  void clearWindow();
  bool live(uint32_t now) const;
  bool stable(uint32_t now, float maxSpanCounts) const;
  float rawMean() const;
  int32_t rawMedian3() const;
  bool hasReading() const { return used_!=0; }
  uint32_t sampleNumber() const { return serial_; }
private:
  static const byte N = 23;
  int32_t counts_[N] = {};
  uint32_t times_[N] = {};
  byte next_=0, used_=0;
  bool valid_=false;
  uint32_t lastGood_=0, lastRead_=0, serial_=0;
};
