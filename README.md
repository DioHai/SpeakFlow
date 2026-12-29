# SpeakFlow

**接手项目请先读 [产品规划与开发交接手册](ROADMAP.md)**。先看第 2 节功能状态和第 9 节验收顺序，再看第 4、5 节确认优先级和验收范围。第 10 节列出需要负责人决定的事项。

**合并版请先看 [合并与验收记录](MERGE.md)。** 含餐厅、酒店、跟读复核、学习记录和本地 AI。源码副本不随 Git 分发音频；请分别运行 render.ps1 和 render-hotel.ps1 生成两课示范音。

Windows 本地英语口语练习原型。用 25 分钟走完入座、饮品、主菜、调整订单和结账五个场景。40 句中英字幕支持单句循环、变速精听、录音和原音对比。

AI 服务员支持逐句发送和连续对话。连续模式按音量和停顿判断说话起止，开口可中断朗读。建议佩戴耳机，减少外放引起的误触发。

## 对话与隐私

连续模式用本机临时转写判断是否延长停顿，慢速练习给想词留出更多时间。点击“我还没说完”可以延后发送，最长 30 秒。也能用逐句说话或直接输入英文。设备与隐私菜单提供麦克风选择、输入电平、静音及扬声器试听。

可选课后点评只在本次练习结束后使用。先核对转写并点击「按修正稿复查」，再点「课后点评本句」确认。只把这一句交给本机服务，不会修改对话、订单或学习档案。点评以原句证据、解释、参考表达和两道变式练习呈现。数量、否定或食材等内容不能核对时会保留已有提示。模型仍可能误判，可直接忽略。新对话优先，会中止正在等待的可选点评。

本机 [llama.cpp b7950 结构化输出](https://github.com/ggml-org/llama.cpp/blob/b7950/tools/server/README.md)需支持 JSON schema。运行 `python -m unittest test_post_review test_speech_web` 检查并发、数据范围和异常回退。

在“设备与隐私”中展开“本机诊断”后，点击生成预览。报告只包括协议和 Python 版本、资源就绪情况、语音能力及本页计时。不会自动复制、保存或发送到外部。诊断只验证文件可读性和示范音结构，不能代替模型校验或听感测试。取消回复时最多发送两次取消请求，不会自动重发学习者的录音或文字。

设备与隐私中可以先选耳机或外放，保持安静后测量 1.5 秒底噪。只分析本页音量，不把采样送入识别，也不自动开始对话。调整设备或模式后需重新测量。环境较吵时可改用逐句模式。外放档提高打断条件，仍可能漏听轻声或误判回声。

课程进度与本页引导学习时长分开。语音采集时间按收到的非静音模式音频帧计算，估算开口时长按达到发言条件的片段计算，均不作为掌握判定。末尾静音包含在采集时长内，首段文本耗时从识别结束起算，首段就绪从服务开始处理起算，首次播放按浏览器事件记录。各段计时存在重叠，不能直接相加。刷新后这些数字清零。


每页会话独立，最多 32 页，空闲两小时后失效。页面携带最近 10 轮有效问答，临时转写不进入对话。清空或切场景释放本页记录。退出服务会影响所有页面。安装 coach.js 后可回听、修正转写，选择即时或结束后查看反馈。默认只影响本页复查。可对最近一轮点击「用修正稿重新回答」并确认，成功后替换这轮上下文，旧回答留在页面供对照。失败、取消和中断不会替换上下文。

课程目录可以检索例句并定位到课程。餐厅任务共用一份临时模拟订单，切换教学场景会重置 AI 上下文，模拟订单仍保留。默认不带入对话。主动勾选一次后，可将下一句成功完成的对话带入草稿，核对后再手动确认。重答不会自动改动草稿或订单。练习仅能识别有限的点餐句式，无法处理真实订单或付款。


使用 `node test-pause.cjs`、`node test-playback.cjs`、`node integration.cjs` 和 `python -m unittest test_speech_protocol test_speech_web` 验证。HTTP 测试依赖 numpy，使用模拟模型。保留 /turn，新增 /preview、/stream、/cancel。流式模型需支持 [llama.cpp 对话接口](https://github.com/ggml-org/llama.cpp/blob/b7950/tools/server/README.md)。页面分开报告合成就绪和播放事件，仍需真人听感验证。

## 课程练习与复习

选定起句和末句后点击区间复读，可以跨场景练习。空格播放或停止，左右键切句，Esc 停止。焦点在输入框、按钮或菜单时优先操作当前控件。每句可临时对比最近两次录音，也可随时清除。页面重新加载后录音消失。

进度默认仅供本次练习使用。主动开启本地保存后，可以回到上次的位置和语速，管理收藏和复习。恢复位置不会自动播放或打开麦克风。学习备份不含录音和转写。切换浏览器、启动方式或本机端口前先手动导出，再在新页面导入。

离线检查可在项目目录运行 `node test-study.cjs`、`node test-practice.cjs` 和 `node test-recording.cjs`。

## 选择启动方式

双击 `Start.cmd` 选择 1 直接进入课程，选择 2 自检后启动本地 AI，选择 3 仅检查资源。课程模式不启动 Python 或模型。缺少示范音时仍可查看字幕，点原音可定位文件。AI 预热需要 `audio/1.wav`。其他示范音缺失会显示提示。

命令行可用 `Start.cmd --course`、`--ai`、`--check` 或 `--test`。最后一项沿用无浏览器的服务测试入口。检查失败返回非零。自检会核对文件头、示范音可读性、模块和端口，不下载资源。显存、驱动、模型完整性与设备仍需实测。启动器阻止同一 Windows 会话从同一目录重复加载模型。以服务打印的回环地址为准，端口冲突时自动更换。

模型启动时分四步显示加载和预热状态。Windows 版本将本次启动的模型服务加入私有[作业对象](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)，启用[句柄关闭时回收关联进程](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_limit_information)。如果系统拒绝关联，取消本次启动。正常退出仍先等待子进程退出，超时再强制结束本次子进程。进程创建至关联完成之间存在短暂窗口。

运行 `python -m unittest test_owned_model` 可用替身检查退出路径。还需在独立 Windows 环境分别验证正常退出、关闭控制台和启动异常，每种重复三次，核对本次端口释放，其他实例不受影响。


连续对话遇到断线或服务内部错误会停止收音，音量过低时仍可继续说话。离开页面将停止跟读并丢弃未完成的录音。若浏览器还在等待麦克风授权，可以点停止取消，迟到的授权不会开始录音。无需设备的回归检查可运行 `node test-recording.cjs` 和 `python -m unittest test_preflight`。

## 先体验课程

在 Windows 10 或 11 上安装英语语音 Microsoft Zira Desktop。在仓库根目录用 Windows PowerShell 5.1 运行以下脚本生成 40 个示范音，然后打开 `index.html`。此模式不依赖 Python 或 AI 模型。

```powershell
.\render.ps1
.\render-hotel.ps1
```

## 启用本地 AI

准备 Windows x64、Python 3.10、支持 Vulkan 的显卡及驱动、Edge 或 Chrome。先完成上面的示范音生成。首次准备依赖和模型需要联网，准备完成后可以离线练习。

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
```

从以下项目获取运行资源，路径相对于仓库根目录。

| 资源 | 放置位置 |
| --- | --- |
| [llama.cpp b7950](https://github.com/ggml-org/llama.cpp/releases/tag/b7950) 的 llama-b7950-bin-win-vulkan-x64.zip | 解压至 `llama`，确保 `llama/llama-server.exe` 和配套 DLL 同目录 |
| [Qwen3-4B-GGUF](https://huggingface.co/Qwen/Qwen3-4B-GGUF/tree/main) | `models/Qwen3-4B-Q4_K_M.gguf` |
| [faster-whisper-base.en](https://huggingface.co/Systran/faster-whisper-base.en/tree/main) | 将 model.bin、config.json、tokenizer.json、vocabulary.txt 放入 `models/asr` |
| [Piper Lessac medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium) | 将 en_US-lessac-medium.onnx 和 en_US-lessac-medium.onnx.json 放入 `models` |

双击 `Start.cmd`，等待预热后打开本机页面。默认地址为 `http://127.0.0.1:18765/`，端口冲突时请看启动窗口。详细操作和复测方法见[使用说明](使用说明.md)。

## 测试与隐私

安装 Node.js 后可运行 `node test.cjs` 测试课程，运行 `node integration.cjs` 模拟连续和逐句交互。模型就绪后，在项目目录运行 `.\.venv\Scripts\python.exe -X utf8 continuous.py` 测试五轮合成语音。测试不使用真人麦克风，无法验证具体设备的回声消除效果。

语音和对话在本机处理。仅限单用户本地演示，对话历史按页面隔离，请勿暴露到公网。仓库不含模型、第三方二进制、录音和运行日志。

## 许可

本项目原创代码和课程文本使用 [MIT 许可](LICENSE)。第三方依赖、模型、音色和系统语音受各自许可条款约束。
