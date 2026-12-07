#include "scale.h"

namespace {
constexpr byte DATA_PIN=32, CLOCK_PIN=33;
portMUX_TYPE hxLock=portMUX_INITIALIZER_UNLOCKED;
}

void BenchScale::begin() {
  pinMode(CLOCK_PIN, OUTPUT);
  digitalWrite(CLOCK_PIN, LOW);
  pinMode(DATA_PIN, INPUT_PULLUP);
}
void BenchScale::clearWindow() { used_=0; next_=0; }
bool BenchScale::live(uint32_t now) const { return valid_ && now-lastGood_<850; }
void BenchScale::poll(uint32_t now) {
  if (now-lastRead_<100 || digitalRead(DATA_PIN)==HIGH) return;
  lastRead_=now;
  uint32_t bits=0;
  // HX711 channel A, gain 128. Keep SCK HIGH pulses short; no blocking data wait.
  portENTER_CRITICAL(&hxLock);
  for (byte i=0;i<24;i++) {
    digitalWrite(CLOCK_PIN,HIGH);
    delayMicroseconds(1);
    bits=(bits<<1) | (digitalRead(DATA_PIN)==HIGH ? 1u : 0u);
    digitalWrite(CLOCK_PIN,LOW);
    delayMicroseconds(1);
  }
  digitalWrite(CLOCK_PIN,HIGH);
  delayMicroseconds(1);
  digitalWrite(CLOCK_PIN,LOW);
  delayMicroseconds(1);
  bool conversionEnded=digitalRead(DATA_PIN)==HIGH;
  portEXIT_CRITICAL(&hxLock);
  int32_t value=(bits&0x800000u) ? int32_t(bits)-0x1000000 : int32_t(bits);
  if (!conversionEnded || value>8388350 || value< -8388350) {
    valid_=false;
    clearWindow();
    return;
  }
  if (!live(now)) clearWindow();
  lastGood_=now;
  valid_=true;
  counts_[next_]=value;
  times_[next_]=now;
  next_=(next_+1)%N;
  if (used_<N) ++used_;
  ++serial_;
}
bool BenchScale::stable(uint32_t now, float maxSpanCounts) const {
  if (!live(now) || used_!=N || now-times_[next_]<2100) return false;
  int32_t lo=counts_[0],hi=lo;
  for (byte i=1;i<N;i++) {
    if (counts_[i]<lo) lo=counts_[i];
    if (counts_[i]>hi) hi=counts_[i];
  }
  return float(hi-lo)<=maxSpanCounts;
}
float BenchScale::rawMean() const {
  if (!used_) return NAN;
  int64_t total=0;
  for (byte i=0;i<used_;i++) total+=counts_[i];
  return float(double(total)/used_);
}
int32_t BenchScale::rawMedian3() const {
  if (!used_) return 0;
  byte i=(next_+N-1)%N;
  int32_t a=counts_[i];
  if (used_<3) return a;
  int32_t b=counts_[(i+N-1)%N],c=counts_[(i+N-2)%N];
  if (a>b) { int32_t t=a; a=b; b=t; }
  if (b>c) b=c;
  return a>b ? a:b;
}
