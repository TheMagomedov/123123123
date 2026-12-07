#include <Arduino.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <esp_system.h>
#include <math.h>
#include "station.h"
#include "scale.h"

namespace {
constexpr byte VALVE_PIN=25, WATER_PIN=26, STOP_PIN=27;
constexpr uint32_t MAX_RUN_MS=360000, HEARTBEAT_MS=5000, PROGRESS_MS=25000;
// This build is for a 5 kg load cell. Includes reserve for the top platform.
constexpr float MAX_NET_GRAMS=4000.0f;
constexpr uint32_t MAGIC=0x4B500101;
struct Calibration {
  uint32_t magic;
  float zero, countsPerGram; // the sign is determined by the bridge wiring
} cal={0,0,0};
Preferences prefs;
bool storeOpen=false, heartbeatSeen=false;
uint32_t lastHeartbeat=0;
BenchScale scale;
char boot[17],permit[17];
enum Phase {IDLE, RUNNING, SETTLING};
Phase phase=IDLE;
char activeId[65]="";
float target=0,base=0,lastReliable=0,lastObserved=0,checkpoint=0,atClosure=0;
uint32_t started=0,checkpointAt=0,closed=0,lastObservedAt=0,observedSample=0;
const char *stopReason="";
bool measurementIntact=false, physicalOkPrevious=false;
uint32_t physicalOkSince=0;
struct Result {
  char id[65];
  const char *reason;
  float actual,lastReliable;
  bool valid;
} last={};

struct Receipt {
  char id[65];
  uint32_t signature;
  const char *reason;
};
Receipt receipts[12]={};
byte writeReceipt=0;
uint32_t lastStatus=0;

void randomToken(char (&out)[17]) {
  snprintf(out,sizeof(out),"%08lx%08lx",(unsigned long)esp_random(),(unsigned long)esp_random());
}
bool calibrated() { return cal.magic==MAGIC && isfinite(cal.countsPerGram) && fabsf(cal.countsPerGram)>=25; }
bool waterOk() { return digitalRead(WATER_PIN)==LOW; }
bool stopOk() { return digitalRead(STOP_PIN)==LOW; }
bool heartbeatOk(uint32_t now) { return heartbeatSeen && now-lastHeartbeat<HEARTBEAT_MS; }
float grams(float counts) { return (counts-cal.zero)/cal.countsPerGram; }
float round01(float x) { return roundf(x*10.0f)*0.1f; }
float spanLimit() { return calibrated() ? fabsf(cal.countsPerGram)*0.9f : 1000.0f; }
bool stable(uint32_t now) { return scale.stable(now,spanLimit()); }

void sendDoc(const JsonDocument &doc) { serializeJson(doc,Serial); Serial.write('\n'); }
void putResult(JsonObject obj) {
  obj["runId"]=last.id;
  obj["reason"]=last.reason;
  obj["valid"]=last.valid;
  if (last.valid) obj["actualG"]=round01(last.actual); else obj["actualG"]=nullptr;
  obj["lastReliableG"]=round01(last.lastReliable);
}
void sendStatus(uint32_t now) {
  StaticJsonDocument<1024> doc;
  doc["type"]="status";
  doc["protocol"]=1;
  doc["boot"]=boot;
  doc["startToken"]=permit;
  doc["state"]=phase==IDLE?"idle":(phase==RUNNING?"running":"settling");
  doc["calibrated"]=calibrated();
  doc["zeroed"]=cal.magic==MAGIC;
  doc["scaleOk"]=scale.live(now);
  doc["stable"]=stable(now);
  doc["waterOk"]=waterOk();
  doc["stopOk"]=stopOk();
  if (calibrated() && scale.live(now) && scale.hasReading()) doc["massG"]=round01(grams(scale.rawMedian3()));
  else doc["massG"]=nullptr;
  if (phase==IDLE) {
    doc["runId"]=nullptr; doc["targetMl"]=nullptr; doc["deliveredG"]=nullptr;
  } else {
    doc["runId"]=activeId; doc["targetMl"]=target; doc["deliveredG"]=round01(lastReliable);
  }
  if (last.id[0]) putResult(doc.createNestedObject("lastResult")); else doc["lastResult"]=nullptr;
  sendDoc(doc);
  lastStatus=now;
}
void ack(const char *id,const char *reason) {
  StaticJsonDocument<384> doc;
  doc["type"]="ack"; doc["id"]=id; doc["boot"]=boot;
  doc["ok"]=strcmp(reason,"ok")==0; doc["reason"]=reason;
  sendDoc(doc);
}
void finish(bool valid,float value) {
  digitalWrite(VALVE_PIN,LOW);
  strlcpy(last.id,activeId,sizeof(last.id));
  last.reason=stopReason; last.actual=value; last.valid=valid;
  last.lastReliable=valid?value:lastReliable;
  phase=IDLE; activeId[0]=0;
  StaticJsonDocument<512> doc;
  JsonObject obj=doc.to<JsonObject>();
  obj["type"]="result"; obj["boot"]=boot;
  putResult(obj);
  sendDoc(doc);
  sendStatus(millis());
}
void closeValve(const char *reason,uint32_t now,bool readingIntact=true) {
  digitalWrite(VALVE_PIN,LOW);
  if (phase!=RUNNING) return;
  phase=SETTLING; stopReason=reason; closed=now; atClosure=lastReliable;
  measurementIntact=readingIntact;
  // Only post-closure measurements may qualify as the final plateau.
  scale.clearWindow();
}
const char* startDose(const char *id,const char *token,int ml,uint32_t now) {
  if (strcmp(permit,token)!=0) return "stale_token";
  // Consume every well-formed permit, even if an interlock rejects the start.
  // A repeated, previously blocked packet must never begin watering.
  randomToken(permit);
  if (phase!=IDLE) return "busy";
  if (ml<10 || ml>120) return "dose_range";
  if (!stopOk()) return "stop_button";
  if (!waterOk()) return "empty";
  if (!physicalOkPrevious || now-physicalOkSince<350) return "interlock";
  if (!heartbeatOk(now)) return "heartbeat_lost";
  if (!calibrated()) return "uncalibrated";
  if (!scale.live(now)) return "scale_lost";
  if (!stable(now)) return "unstable";
  const float gross=grams(scale.rawMean());
  if (gross< -2.0f || gross+ml>MAX_NET_GRAMS) return "load_range";
  base=gross; target=ml; started=checkpointAt=lastObservedAt=now;
  lastReliable=lastObserved=checkpoint=0;
  observedSample=scale.sampleNumber();
  strlcpy(activeId,id,sizeof(activeId));
  phase=RUNNING; measurementIntact=true;
  digitalWrite(VALVE_PIN,HIGH);
  return "ok";
}
const char* calibrate(bool zero,float reference,uint32_t now) {
  if (phase!=IDLE) return "busy";
  if (!scale.live(now)) return "scale_lost";
  if (!stable(now)) return "unstable";
  Calibration fresh=cal;
  if (zero) { fresh.magic=MAGIC; fresh.zero=scale.rawMean(); fresh.countsPerGram=0; }
  else {
    if (cal.magic!=MAGIC) return "zero_first";
    if (!isfinite(reference) || reference<50 || reference>1000) return "reference_range";
    const float counts=(scale.rawMean()-cal.zero)/reference;
    if (fabsf(counts)<25 || fabsf(counts)>10000) return "cal_span";
    fresh.countsPerGram=counts;
  }
  if (!storeOpen || prefs.putBytes("cal",&fresh,sizeof(fresh))!=sizeof(fresh)) return "storage";
  cal=fresh;
  return "ok";
}
void monitor(uint32_t now) {
  const bool inputs=waterOk() && stopOk();
  if (inputs && !physicalOkPrevious) physicalOkSince=now;
  physicalOkPrevious=inputs;
  if (phase==IDLE) return;
  if (phase==RUNNING) {
    if (!stopOk()) {closeValve("stop_button",now); return;}
    if (!waterOk()) {closeValve("empty",now); return;}
    if (!heartbeatOk(now)) {closeValve("heartbeat_lost",now); return;}
    if (!scale.live(now)) {closeValve("scale_lost",now,false); return;}
    if (now-started>=MAX_RUN_MS) {closeValve("timeout",now); return;}
  } else if (!scale.live(now)) {
    measurementIntact=false;
    if (strcmp(stopReason,"complete")==0) stopReason="scale_lost";
  }
  if (scale.live(now) && scale.hasReading() && observedSample!=scale.sampleNumber()) {
    observedSample=scale.sampleNumber();
    const float measured=grams(scale.rawMedian3())-base;
    // At nominal 1.5–4 L/h, genuine increments are well below this envelope.
    const float dt=float(now-lastObservedAt)/1000.0f;
    const bool implausible=measured< -2 || measured>target+12 || measured<lastReliable-2.5f ||
      fabsf(measured-lastObserved)>(2.5f+2.5f*fminf(dt,1.0f));
    if (implausible) {
      if (phase==RUNNING) {closeValve("weight_jump",now,false); return;}
      measurementIntact=false;
      if (strcmp(stopReason,"complete")==0) stopReason="weight_jump";
    } else if (measurementIntact) {
      lastReliable=fmaxf(0,measured);
    }
    lastObserved=measured; lastObservedAt=now;
  }
  if (phase==RUNNING) {
    if (lastReliable>=target) {closeValve("complete",now); return;}
    if (lastReliable>=checkpoint+2.0f) {
      checkpoint=lastReliable; checkpointAt=now;
    } else if (now-checkpointAt>=PROGRESS_MS) {closeValve("no_gain",now); return;}
  } else {
    if (now-closed>=4000 && measurementIntact && stable(now)) {
      const float finalMass=grams(scale.rawMean())-base;
      if (finalMass< -1.0f || finalMass>target+12.0f) {
        stopReason="weight_jump"; finish(false,NAN); return;
      }
      if (finalMass-atClosure>4 && strcmp(stopReason,"complete")==0) stopReason="afterflow";
      finish(true,fmaxf(0,finalMass)); return;
    }
    if (!measurementIntact || now-closed>=15000) {
      if (measurementIntact && strcmp(stopReason,"complete")==0) stopReason="unstable_final";
      finish(false,NAN);
    }
  }
}
bool validId(const char *id) {
  size_t n=strnlen(id,65);
  if (n<8 || n>64) return false;
  for (;*id;id++) if (!isalnum((unsigned char)*id) && *id!='-' && *id!='_') return false;
  return true;
}
uint32_t hashLine(const char *s) {
  uint32_t h=2166136261UL;
  for (;*s;s++) h=(h^(uint8_t)*s)*16777619UL;
  return h;
}
void dispatch(char *line,uint32_t now) {
  const uint32_t signature=hashLine(line);
  StaticJsonDocument<768> cmd;
  if (deserializeJson(cmd,line) || !cmd.is<JsonObject>()) return;
  const char *op=cmd["op"]|"";
  if (!strcmp(op,"status")) {sendStatus(now);return;}
  const char *id=cmd["id"]|"";
  if (strcmp(cmd["boot"]|"",boot)) {if(validId(id)) ack(id,"stale_boot");return;}
  if (!strcmp(op,"heartbeat")) {heartbeatSeen=true;lastHeartbeat=now;return;}
  if (!validId(id)) return;
  for (const Receipt &r:receipts) {
    if (!strcmp(r.id,id)) { ack(id,r.signature==signature?r.reason:"id_conflict"); sendStatus(now); return; }
  }
  const char *outcome="unknown_op";
  if (!strcmp(op,"stop")) {closeValve("operator_stop",now);outcome="ok";}
  else if (!strcmp(op,"start")) {
    const int ml=cmd["ml"].is<int>()?cmd["ml"].as<int>():0;
    outcome=startDose(id,cmd["token"]|"",ml,now);
  }
  else if (!strcmp(op,"zero")) outcome=calibrate(true,0,now);
  else if (!strcmp(op,"calibrate")) outcome=calibrate(false,cmd["grams"].is<float>()?cmd["grams"].as<float>():NAN,now);
  Receipt &r=receipts[writeReceipt]; writeReceipt=(writeReceipt+1)%12;
  strlcpy(r.id,id,sizeof(r.id)); r.signature=signature; r.reason=outcome;
  ack(id,outcome);
  sendStatus(now);
}
void receive() {
  static char line[384];
  static size_t length=0;
  static bool discard=false;
  // Limit each pass so malformed serial traffic never starves the interlocks.
  for (unsigned int i=0;i<256 && Serial.available();i++) {
    int b=Serial.read();
    if (b=='\n') {
      if (length && !discard) {line[length]=0; dispatch(line,millis());}
      length=0; discard=false; break;
    }
    if (b=='\r' || discard) continue;
    if (b<=0 || length>=sizeof(line)-1) {discard=true;continue;}
    line[length++]=char(b);
  }
}
} // namespace
void stationSetup() {
  digitalWrite(VALVE_PIN,LOW); pinMode(VALVE_PIN,OUTPUT); digitalWrite(VALVE_PIN,LOW);
  pinMode(WATER_PIN,INPUT_PULLUP); pinMode(STOP_PIN,INPUT_PULLUP);
  scale.begin();
  Serial.begin(115200);
  randomToken(boot); randomToken(permit);
  storeOpen=prefs.begin("kaplya",false);
  if (storeOpen && prefs.getBytesLength("cal")==sizeof(cal)) {
    Calibration stored={};
    prefs.getBytes("cal",&stored,sizeof(stored));
    if (stored.magic==MAGIC && isfinite(stored.zero) &&
        isfinite(stored.countsPerGram) && fabsf(stored.countsPerGram)<=10000) cal=stored;
  }
  sendStatus(millis());
}
void stationLoop() {
  const uint32_t now=millis();
  scale.poll(now);
  monitor(now);
  receive();
  if (millis()-lastStatus>=500) sendStatus(millis());
  delay(1);
}
