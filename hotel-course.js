window.SpeakFlowHotelPack = {
  "schemaVersion": 1,
  "id": "hotel",
  "version": 1,
  "title": "酒店入住",
  "level": "基础会话",
  "languages": [
    "en-US",
    "zh-CN"
  ],
  "author": "SpeakFlow",
  "license": "原创课程文本 MIT，系统合成音频请按本地授权使用",
  "tags": [
    "酒店",
    "旅行英语",
    "入住",
    "听写"
  ],
  "speakers": [
    {
      "id": "desk",
      "label": "前台  Front desk"
    },
    {
      "id": "guest",
      "label": "住客  Guest"
    }
  ],
  "rounds": [
    {
      "id": "listen",
      "label": "精听",
      "ms": 10000
    },
    {
      "id": "repeat",
      "label": "跟读",
      "ms": 12000
    },
    {
      "id": "review",
      "label": "复述",
      "ms": 10000
    }
  ],
  "scenes": [
    {
      "id": "reservation",
      "title": "确认预订",
      "lines": [
        {
          "id": "welcome",
          "speaker": "desk",
          "en": "Good evening. Are you checking in?",
          "zh": "晚上好。您是来办理入住的吗？",
          "audio": "audio/hotel/0.wav"
        },
        {
          "id": "nights",
          "speaker": "guest",
          "en": "Yes, I have a reservation for two nights.",
          "zh": "是的，我订了两晚。",
          "audio": "audio/hotel/1.wav"
        },
        {
          "id": "dates",
          "speaker": "desk",
          "en": "I have you down for July twelfth to July fourteenth.",
          "zh": "这里登记的是七月十二日入住，十四日退房。",
          "audio": "audio/hotel/2.wav"
        },
        {
          "id": "breakfast",
          "speaker": "guest",
          "en": "That's right. Does the rate include breakfast?",
          "zh": "没错。房费包含早餐吗？",
          "audio": "audio/hotel/3.wav"
        }
      ]
    },
    {
      "id": "room",
      "title": "房型与需求",
      "lines": [
        {
          "id": "king",
          "speaker": "desk",
          "en": "Yes, breakfast is included. I have a room with one king bed.",
          "zh": "包含早餐。这里给您安排的是一张特大床的房间。",
          "audio": "audio/hotel/4.wav"
        },
        {
          "id": "twin",
          "speaker": "guest",
          "en": "Actually, we booked a room with two single beds.",
          "zh": "其实，我们订的是有两张单人床的房间。",
          "audio": "audio/hotel/5.wav"
        },
        {
          "id": "floor",
          "speaker": "desk",
          "en": "Let me check. There's a twin room on the sixth floor.",
          "zh": "我查一下。六楼有一间双床房。",
          "audio": "audio/hotel/6.wav"
        },
        {
          "id": "quiet",
          "speaker": "guest",
          "en": "Is it away from the elevator?",
          "zh": "房间离电梯远吗？",
          "audio": "audio/hotel/7.wav"
        },
        {
          "id": "courtyard",
          "speaker": "desk",
          "en": "It is. It faces the courtyard, so it's quieter.",
          "zh": "是的。房间朝向内院，所以更安静。",
          "audio": "audio/hotel/8.wav"
        },
        {
          "id": "cards",
          "speaker": "guest",
          "en": "That sounds great. Could we have two key cards?",
          "zh": "听起来不错。能给我们两张房卡吗？",
          "audio": "audio/hotel/9.wav"
        }
      ]
    },
    {
      "id": "checkout",
      "title": "退房与行李",
      "lines": [
        {
          "id": "keys",
          "speaker": "desk",
          "en": "Of course. Here are your keys.",
          "zh": "当然可以。这是你们的房卡。",
          "audio": "audio/hotel/10.wav"
        },
        {
          "id": "when",
          "speaker": "guest",
          "en": "What time do we need to check out?",
          "zh": "我们需要几点前退房？",
          "audio": "audio/hotel/11.wav"
        },
        {
          "id": "deadline",
          "speaker": "desk",
          "en": "By eleven in the morning.",
          "zh": "最晚上午十一点。",
          "audio": "audio/hotel/12.wav"
        },
        {
          "id": "luggage",
          "speaker": "guest",
          "en": "Could you store our bags until three this afternoon?",
          "zh": "可以帮我们把行李寄存到今天下午三点吗？",
          "audio": "audio/hotel/13.wav"
        },
        {
          "id": "desk",
          "speaker": "desk",
          "en": "Certainly. Bring them to the front desk when you check out.",
          "zh": "当然可以。退房时把行李拿到前台就行了。",
          "audio": "audio/hotel/14.wav"
        }
      ]
    }
  ]
};
