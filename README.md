# SpeakFlow

**接手项目请先读 [产品规划与开发交接手册](ROADMAP.md)**。先看第 9 节核对版本，再看第 4、5 节确认优先级和验收范围。第 10 节列出需要负责人决定的事项。

本次更新仅发布需求和交接文档。手册中语义断句、流式分句朗读、口语纠错等本地迭代能力尚未随本次更新发布。下面的运行步骤适用于本仓库的代码基线。

Windows 本地英语口语练习原型。用 25 分钟走完入座、饮品、主菜、调整订单和结账五个场景。40 句中英字幕支持单句循环、变速精听、录音和原音对比。

AI 服务员支持逐句发送和连续对话。连续模式按音量和停顿判断说话起止，开口可中断朗读。建议佩戴耳机，减少外放引起的误触发。

## 先体验课程

在 Windows 10 或 11 上安装英语语音 Microsoft Zira Desktop。在仓库根目录用 Windows PowerShell 5.1 运行以下脚本生成 40 个示范音，然后打开 `index.html`。此模式不依赖 Python 或 AI 模型。

```powershell
.\render.ps1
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

语音和对话在本机处理。仅限单用户本地演示，同一服务的标签页共用对话历史，请勿暴露到公网。仓库不含模型、第三方二进制、录音和运行日志。

## 许可

本项目原创代码和课程文本使用 [MIT 许可](LICENSE)。第三方依赖、模型、音色和系统语音受各自许可条款约束。
