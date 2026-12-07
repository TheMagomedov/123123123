#pragma once
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <deque>
#include <sys/types.h>
using byte=uint8_t;
constexpr int LOW=0,HIGH=1,OUTPUT=1,INPUT_PULLUP=2;
using portMUX_TYPE=int;
#define portMUX_INITIALIZER_UNLOCKED 0
#define portENTER_CRITICAL(x) (void)(x)
#define portEXIT_CRITICAL(x) (void)(x)
uint32_t millis();
void delay(uint32_t);
void delayMicroseconds(unsigned);
void digitalWrite(int,int);
int digitalRead(int);
void pinMode(int,int);
struct SerialFake {
  std::deque<int> in;
  std::string out;
  void begin(int){}
  int available(){return in.size();}
  int read(){int b=in.front();in.pop_front();return b;}
  size_t write(uint8_t v){out+=char(v);return 1;}
  size_t write(const uint8_t *p,size_t n){out.append((const char*)p,n);return n;}
};
extern SerialFake Serial;
