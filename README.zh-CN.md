# Pixel Office

[English](./README.md) | 简体中文

Pixel Office 是一款 Orca 右侧栏插件，用像素角色实时展示本机的 Bot、派工 Worker 和终端 Agent。成员调用工具或任务状态变化时，对应工位的标签和动画会随之更新。

<p align="center">
  <img src="./docs/assets/studio-live-zh.gif" alt="Orca 侧栏中的 Bot 工位、两个项目房间和休息区"><br>
  <sub>顶部常驻 4 位 Bot，当前房间有 6 位 Worker。所有演示均使用虚构数据。</sub>
</p>

## 展示效果与功能

### Bot 工位与项目房间

Bot 的双屏工位常驻面板顶部，有待确认事项时会显示「等你拍板」气泡和数量。下方的 Worker 和终端 Agent 按项目分组。点击项目名切换房间，也可以按成员名、模型、项目、分支或任务搜索。

<p align="center">
  <img src="./docs/assets/room-themes.png" alt="分别设有任务看板、便签墙、霓虹数据屏和百叶窗的项目房间"><br>
  <sub>每个项目自动分配一套房间主题，共 4 种。</sub>
</p>

<table align="center">
  <tr>
    <td align="center" width="65%">
      <img src="./docs/assets/hero-zh.png" alt="宽屏布局下的 6 个 Worker 工位"><br>
      <sub>520 px 宽 · 每行最多 4 个工位</sub>
    </td>
    <td align="center" width="35%">
      <img src="./docs/assets/sidebar-zh.png" alt="窄侧栏布局下的同一组 Worker"><br>
      <sub>320 px 宽 · 每行 3 个工位</sub>
    </td>
  </tr>
</table>

### 工位详情与跳转

- **将鼠标悬停在工位上**，可以查看任务、模型、来源和用时等信息。提示卡会隐藏工作目录，并自动遮蔽识别出的本机路径。
- **点击 Bot** 打开主聊天。**点击 Worker 或终端 Agent** 优先聚焦对应终端，终端不可用时打开所在工作区。
- **点击右上角的铃铛**可查看待确认事项，以及等待中、受阻或失败的任务。点击事项旁的「跳转」可打开对应会话、终端或工作区。

<p align="center">
  <img src="./docs/assets/interaction-zh.gif" alt="鼠标依次移到两个工位，切换项目并点开铃铛"><br>
  <sub>查看 Worker 和 Bot 的提示卡、切换项目房间、打开待办列表。</sub>
</p>

<p align="center">
  <img src="./docs/assets/tooltip-zh.png" alt="Worker 提示卡中的任务、分支、模型、用时和来源"><br>
  <sub>卡片边框颜色对应当前状态，底栏说明点击工位后的跳转目标。</sub>
</p>

### 角色与动作状态

Bot 有 4 种造型，Worker 的造型按模型家族分配。工位标签显示当前任务状态或最近的工具操作，角色动画随之切换。

<p align="center">
  <img src="./docs/assets/cast-roster.png" alt="按角色和模型家族排列的像素形象"><br>
  <sub>4 款 Bot、12 款 Worker、终端 Agent 和办公室里的黑猫。</sub>
</p>

| 状态 | 工位显示 |
| --- | --- |
| `coding` | 正在编辑或写入文件，角色敲击键盘。 |
| `reading` | 正在读取文件或查看内容，角色抽出纸张与屏幕对照。 |
| `running` | 正在执行命令，工位显示绿色标签。 |
| `searching` | 正在搜索文件或代码，工位显示紫色标签。 |
| `waiting` | 正在等待输入或确认，工位显示提醒。 |
| `failed` | 任务失败，显示器闪红光。 |
| `done` | 任务完成，工位按设置的时长保留。 |
| `idle` | 当前没有活跃任务，屏幕变暗，角色切换到待命动画。 |

<p align="center">
  <img src="./docs/assets/worker-animations.gif" alt="四个不同状态的 Worker 工位"><br>
  <sub>Worker 编码、阅读、报错和待命时的动画。</sub>
</p>

<p align="center">
  <img src="./docs/assets/bot-slacking.gif" alt="两位 Bot 的双屏工位处于待命状态"><br>
  <sub>Bot 待命时的两种手机动画。</sub>
</p>

<p align="center">
  <img src="./docs/assets/arrive-depart.gif" alt="Worker 随光束入座，空工位由推车搬走"><br>
  <sub>当前项目房间内的入座和离场动画。</sub>
</p>

### 休息区与黑猫

休息区位于项目工位下方。黑猫会在沙发旁休息，绕过家具跳上键盘，追逐逗猫棒，也会到碗边吃猫粮、喝水。点击黑猫可触发爱心动画。

<p align="center">
  <img src="./docs/assets/studio-cat.gif" alt="办公室里黑猫的四组动作"><br>
  <sub>踩键盘、追逗猫棒、进食饮水和点击互动。</sub>
</p>

## 工作原理

后台的 `trusted-worker` 从两个本机数据源读取运行状态，合并成一份快照。

1. **Orca Host API** 通过 `workspace.list` 和 `agents.list` 提供工作区与终端 Agent 信息。插件监听 `agent.status.changed` 事件，通过 `agent.tool.before` 和 `agent.tool.after` 钩子识别读取、编辑、搜索和命令执行等操作。
2. **Orca CLI** 提供 Bot 列表、派工关系和待确认事项。插件通过 `orca bot` 和 `orca orchestration` 进行只读查询，优先显示 Worker 实际运行的模型，缺失时使用配置值。合并记录时按终端 ID 和会话 ID 去重，避免重复显示工位。

HTML 面板使用 Canvas 2D 绘制像素场景，无需加载外部资源。面板隐藏时暂停绘制和定时轮询。

每份快照都有递增的版本号，面板会忽略迟到的旧快照。Bot 和房间按名称排序，房间内的工位按成员 ID 排序，刷新时保留滚动位置。只有在完整采集确认留座到期，或连续两轮完整采集都未找到该成员时，才会触发离场动画。

插件在 Orca 的私有存储中保存派工 ID 和完成时间。点击跳转时，插件通过 Orca 打开会话，或使用 `workspace:write` 权限聚焦终端、打开工作区或事项列表。插件不修改项目文件或外部工具配置，也不上传数据。

## 安装与设置

需要 **Orca 1.4.291 或更高版本**。

### 从 GitHub 安装

```sh
orca plugin install Yx1aoq1/orca-pixel-office
```

查看 Orca 列出的权限，确认后执行它返回的授权命令，完成安装。

也可以在 Orca 中选择「设置 → 插件 → 添加插件 → 从 Git URL 安装…」（Settings → Plugins → Add plugin → From a Git URL…），粘贴 `https://github.com/Yx1aoq1/orca-pixel-office`。[社区目录](https://www.onorca.dev/plugins/Yx1aoq1/orca-pixel-office)收录后，也可以直接搜索 **Pixel Office**。批准所需权限后，在右侧栏打开 **Pixel Office**。

### 本地开发

克隆本仓库，在「设置 → 插件 → 开发文件夹」中添加包含 `orca-plugin.json` 的目录，批准权限后即可加载。修改本地文件时，Orca 会自动重新加载插件。

### 插件设置

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `language` | `auto` | 默认跟随浏览器语言，也可指定 `en` 或 `zh-CN`。状态标签始终使用英文。 |
| `completedRetentionMinutes` | `15` | 完工或失败后的留座分钟数，设为 `0` 则不留座。 |
| `showTerminalAgents` | `true` | 在项目房间中显示终端 Agent。 |
| `showIdleStaff` | `false` | 启用终端 Agent 后，在活跃项目中显示闲置终端。 |

### 本地校验

在仓库根目录执行以下命令。

```sh
orca plugin validate . --json
orca plugin check . --json
orca plugin test . --json
```

## 参考项目

- 感谢 [bnhan2710/pixel-hq](https://github.com/bnhan2710/pixel-hq) 为夜间像素办公室、侧栏布局和工位展示提供设计参考。
- 感谢 [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) 提供根据实时活动驱动像素角色动画的思路。
