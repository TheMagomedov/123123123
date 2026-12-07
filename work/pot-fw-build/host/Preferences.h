#pragma once
#include <vector>
#include <cstring>
#include <cstdint>
class Preferences {
  std::vector<uint8_t> v;
public:
  bool begin(const char*,bool){return true;}
  size_t getBytesLength(const char*){return v.size();}
  size_t getBytes(const char*,void *s,size_t n){std::memcpy(s,v.data(),n);return n;}
  size_t putBytes(const char*,const void *s,size_t n){v.assign((const uint8_t*)s,(const uint8_t*)s+n);return n;}
};
