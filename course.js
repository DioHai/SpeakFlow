const scenes = ['入座与看菜单','选择饮品','点主菜与配菜','调整订单','结账与告别'];
const lines = `Good evening! Table for two?|晚上好！两位吗？
Yes, please. Do you have a table by the window?|是的。窗边有座位吗？
Of course. Right this way, please.|当然有。这边请。
Thank you. Could we see the menu?|谢谢。可以看看菜单吗？
Here you go. Our specials are on the first page.|给您。今日特色菜在第一页。
What do you recommend?|您推荐什么？
The grilled chicken is very popular.|烤鸡很受欢迎。
That sounds good. We'll take a look.|听起来不错。我们先看看。
Can I get you something to drink?|两位想喝点什么？
Could we have some water first?|可以先来点水吗？
Still or sparkling?|普通水还是气泡水？
Still water, please.|普通水，谢谢。
Would you like anything else to drink?|还想喝点别的吗？
I'll have an iced tea. My friend would like a lemonade.|我要一杯冰茶。我朋友想要一杯柠檬水。
Would you like sugar in your tea?|您的茶要加糖吗？
No sugar, please. And just a little ice.|不加糖，谢谢。冰块少放一点。
Are you ready to order?|两位准备好点餐了吗？
Yes. I'd like the grilled chicken, please.|好了。我想要一份烤鸡。
That comes with one side. Fries or salad?|附送一份配菜。薯条还是沙拉？
I'll go with the salad.|我选沙拉。
And what would your friend like?|您朋友想吃什么？
She'd like a cheeseburger with fries.|她想要一个芝士汉堡配薯条。
How would she like the burger cooked?|她的汉堡肉饼要几分熟？
Well done, please.|全熟，谢谢。
Would you like any sauce with that?|需要配点酱吗？
Could I get the dressing on the side?|沙拉酱可以另放吗？
Sure. Anything else?|没问题。还需要什么吗？
Could you leave the onions off the burger?|汉堡里可以不放洋葱吗？
Absolutely. Would you like to add some soup?|当然可以。要加一份汤吗？
How much extra is the soup?|加汤要多付多少钱？
It's three dollars more.|再加三美元。
We'll skip the soup, thanks. That's all.|那我们不要汤了，谢谢。就这些。
How was everything?|两位吃得怎么样？
It was delicious. Could we get a box for the fries?|很好吃。能给个盒子打包薯条吗？
Certainly. Would you like to see the dessert menu?|当然。要看看甜品菜单吗？
No, thanks. Could we have the check, please?|不用了，谢谢。请帮我们结账。
Would you like to pay together or separately?|一起付还是分开付？
Together, please. Can I pay by card?|一起付。可以刷卡吗？
Yes. Just tap your card here. Have a great evening!|可以。在这里碰一下卡就行。晚安！
Thank you. You too!|谢谢。您也是！`.split('\n').map(s=>s.split('|'));
