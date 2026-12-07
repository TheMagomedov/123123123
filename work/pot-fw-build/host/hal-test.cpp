#include "Arduino.h"
#include "station.h"
#include <ArduinoJson.h>
#include <iostream>
SerialFake Serial;
uint32_t nowMs=0,convertedAt=0,hbAt=0;
double weight=0,rate=0.0007; // 2.52 L/h
bool output=false,water=true,button=true,scaleOnline=true,hb=true,reverse=false;
unsigned shifted=0;
uint32_t adc=0;
int raw(){return -160000+int(lround(weight*(reverse?-380:380)));}
uint32_t millis(){return nowMs;}
void pinMode(int,int){}
void delayMicroseconds(unsigned){}
void delay(uint32_t ms){nowMs+=ms;if(output)weight+=ms*rate;}
void digitalWrite(int pin,int level){
  if(pin==25)output=level;
  if(pin!=33)return;
  if(level==HIGH){if(!shifted)adc=(uint32_t)raw()&0xffffff; ++shifted;}
  else if(shifted==25){convertedAt=nowMs; shifted=0;}
}
int digitalRead(int pin){
  if(pin==27)return button?LOW:HIGH;
  if(pin==26)return water?LOW:HIGH;
  if(pin!=32 || !scaleOnline)return HIGH;
  if(shifted>=1 && shifted<=24)return !!(adc&(1u<<(24-shifted)));
  return nowMs-convertedAt>=100?LOW:HIGH;
}
using D=DynamicJsonDocument;
std::string session,token,phase;D lastResult(2048),lastAck(1024);
bool calibratedNow=false;
void drain(){
  size_t at=0;
  for(;;){
    auto newline=Serial.out.find('\n',at); if(newline==std::string::npos)break;
    D d(2048); assert(!deserializeJson(d,Serial.out.substr(at,newline-at)));
    if(d["type"]=="status"){
      token=d["startToken"].as<std::string>();session=d["boot"].as<std::string>();
      phase=d["state"].as<std::string>(); calibratedNow=d["calibrated"];
    }
    if(d["type"]=="ack")lastAck=d;
    if(d["type"]=="result")lastResult=d;
    at=newline+1;
  }
  Serial.out.erase(0,at);
}
void enqueue(const std::string &line){for(char c:line)Serial.in.push_back(c);Serial.in.push_back('\n');}
void advance(uint32_t n){
  uint32_t until=nowMs+n;
  while(nowMs<until){
    if(hb && nowMs-hbAt>=500){enqueue("{\"op\":\"heartbeat\",\"boot\":\""+session+"\"}");hbAt=nowMs;}
    stationLoop();
    drain();
  }
}
std::string cmd(const std::string &op,const std::string &id,const std::string &extra=""){
  return "{\"op\":\""+op+"\",\"id\":\""+id+"\",\"boot\":\""+session+"\""+extra+"}";
}
void expects(const std::string &packet,const char *reason){
  enqueue(packet); advance(5); assert(lastAck["reason"]==reason);
}
std::string start(const std::string&id,int ml,const std::string &once=""){
  return cmd("start",id,",\"ml\":"+std::to_string(ml)+",\"token\":\""+(once.empty()?token:once)+"\"");
}
void calibrateScale(bool neg){
  reverse=neg; weight=0; advance(2800);
  expects(cmd("zero","zero-id-00000001"),"ok");
  weight=100; advance(2800);
  expects(cmd("calibrate","cal-id-000000001",",\"grams\":100"),"ok");
  assert(calibratedNow);
  weight=30;advance(2800);
}
void result(const char *reason,bool valid){
  if(lastResult["reason"]!=reason || lastResult["valid"]!=valid){
    std::cerr<<reason<<" wanted, saw ";serializeJson(lastResult,std::cerr);std::cerr<<"\n"; std::abort();
  }
  if(!valid)assert(lastResult["actualG"].isNull());
}
int main(int argc,char **){
  stationSetup();drain();assert(!output);
  calibrateScale(argc>1);
  std::string firstToken=token,packet=start("testdose-00000000001",10);
  expects(packet,"ok"); assert(output);
  expects(packet,"ok"); assert(output);
  advance(22000); assert(!output);
  result("complete",true);
  assert(std::fabs(lastResult["actualG"].as<float>()-10)<0.6);
  expects(packet,"ok");assert(!output);
  expects(start("newid-old-permit",10,firstToken),"stale_token");assert(!output);
  expects(start("test-manual-stop",50),"ok");advance(7500);
  expects(cmd("stop","stop-now-12345"),"ok");assert(!output);advance(5500);
  result("operator_stop",true);assert(lastResult["actualG"].as<float>()>4);
  expects(start("test-no-flow-now",30),"ok");rate=0;advance(31000);
  assert(!output); result("no_gain",true);
  water=false;std::string rejected=start("test-dry-run-001",10);expects(rejected,"empty");assert(!output);
  water=true;advance(400);expects(rejected,"empty");assert(!output);
  rate=.0007;expects(start("test-hb-missing-01",50),"ok");hb=false;advance(5500);assert(!output);
  advance(5500);result("heartbeat_lost",true); hb=true;advance(1000);
  expects(start("test-scale-failure",50),"ok");advance(2000);
  scaleOnline=false;advance(1200);assert(!output);result("scale_lost",false);
  scaleOnline=true;advance(3000);
  expects(start("test-weight-jump",60),"ok");advance(2400);weight+=25;advance(400);assert(!output);result("weight_jump",false);
  advance(3000);expects(start("test-stop-button",120),"ok");button=false;advance(2);assert(!output);
  advance(5000);result("stop_button",true);
  std::cout<<"passed hardware-independent firmware safety, calibration & dosing regressions"<<(reverse?" (reverse)":" (forward)")<<"\n";
}
