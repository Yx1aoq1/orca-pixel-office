# Pixel Office

English | [简体中文](./README.zh-CN.md)

Pixel Office is an Orca plugin that displays local Bots, dispatched Workers and terminal agents as pixel characters in the right sidebar. Desks update in real time as agents use tools or change status.

<p align="center">
  <img src="./docs/assets/studio-live-en.gif" alt="Bot desks, two project rooms and a lounge in the Orca sidebar"><br>
  <sub>Four Bot desks above a project room with six Workers. All examples use fictional data.</sub>
</p>

## What you get

### Bot desks and project rooms

Bots keep their dual-monitor desks at the top of the panel. A **Needs you** bubble shows how many items need your input. Below, Workers and terminal agents are grouped by project. Select a room to see its desks, or search by name, model, project, branch or task.

<p align="center">
  <img src="./docs/assets/room-themes.png" alt="Project rooms with a task board, a corkboard, neon displays and window blinds"><br>
  <sub>Pixel Office assigns one of four room themes to each project.</sub>
</p>

<table align="center">
  <tr>
    <td align="center" width="65%">
      <img src="./docs/assets/hero-en.png" alt="Six Workers in a wide project room"><br>
      <sub>520 px wide · Up to four desks per row</sub>
    </td>
    <td align="center" width="35%">
      <img src="./docs/assets/sidebar-en.png" alt="The same six Workers in a narrow sidebar"><br>
      <sub>320 px wide · Three desks per row</sub>
    </td>
  </tr>
</table>

### Desk details and navigation

- **Hover over a desk** to see the task, model, source and elapsed time when available. The tooltip hides the working directory and masks recognized local paths.
- **Click a Bot** to open its main chat. **Click a Worker or terminal agent** to focus its terminal. If the terminal is unavailable, Orca opens the associated workspace.
- **Click the bell** to see pending decisions and waiting, blocked or failed tasks. Use the Open button beside an item to go to the related chat, terminal or workspace.

<p align="center">
  <img src="./docs/assets/interaction-en.gif" alt="Pointer moving between two desks, selecting another project and opening the bell menu"><br>
  <sub>Worker and Bot tooltips, project switching and the reminders list.</sub>
</p>

<p align="center">
  <img src="./docs/assets/tooltip-en.png" alt="A Worker’s task, branch, model, elapsed time and source"><br>
  <sub>The card border reflects the current status. The footer shows what clicking the desk will open.</sub>
</p>

### Characters and status

Bots have four designs. Worker appearances vary by model family. The desk label shows the current task status or recent tool activity, and the animation changes with it.

<p align="center">
  <img src="./docs/assets/cast-roster.png" alt="Character designs grouped by role and model family"><br>
  <sub>Four Bots, twelve Worker designs, a terminal agent and the office cat.</sub>
</p>

| Status | What it shows |
| --- | --- |
| `coding` | Editing or writing files. The character types at the keyboard. |
| `reading` | Reading a file or reviewing content. The character compares pages with the screen. |
| `running` | Running a command. The desk has a green status label. |
| `searching` | Searching files or code. The desk has a purple status label. |
| `waiting` | Waiting for input or a decision. The desk shows an alert. |
| `failed` | The task failed. The monitor flashes red. |
| `done` | The task finished. The desk stays visible for the configured retention period. |
| `idle` | No active task. The monitors dim and the character switches to idle animations. |

<p align="center">
  <img src="./docs/assets/worker-animations.gif" alt="Four animated Worker desks"><br>
  <sub>Worker animations for coding, reading, errors and idle time.</sub>
</p>

<p align="center">
  <img src="./docs/assets/bot-slacking.gif" alt="Two Bots with their monitors dimmed"><br>
  <sub>Two phone animations available to idle Bots.</sub>
</p>

<p align="center">
  <img src="./docs/assets/arrive-depart.gif" alt="A Worker appears at a desk and an empty desk leaves on a cart"><br>
  <sub>Arrival and departure animations in the active project room.</sub>
</p>

### Lounge and cat

The lounge sits below the project desks. The cat rests by the sofa, walks around furniture, jumps onto keyboards, chases a feather toy and visits the food and water bowls. Click the cat to trigger a heart animation.

<p align="center">
  <img src="./docs/assets/studio-cat.gif" alt="Four views of the cat in the office"><br>
  <sub>Keyboard, feather toy, feeding and click interactions.</sub>
</p>

## How it works

A background `trusted-worker` combines two local data sources into a single snapshot.

1. **Orca Host API.** `workspace.list` and `agents.list` provide workspaces and terminal agents. The worker listens for `agent.status.changed` and uses the `agent.tool.before` and `agent.tool.after` hooks to classify reads, edits, searches and commands.
2. **Orca CLI.** Read-only queries to `orca bot` and `orca orchestration` identify Bots, their dispatched Workers and pending decisions. For Workers, the runtime model takes precedence over the configured model. The worker matches records by terminal and session IDs to avoid duplicate desks.

The HTML panel draws the office with Canvas 2D and loads no external assets. It pauses drawing and polling while hidden.

Each snapshot has an increasing revision number. The panel ignores late responses with older revisions. Bots and rooms are sorted by name, desks by member ID. Refreshes preserve the scroll position. A desk leaves only after a complete refresh confirms its retention period has expired or two consecutive complete refreshes report the member missing.

The plugin stores dispatch IDs and completion times in its private Orca storage. When you click a desk or reminder, the plugin opens a chat through Orca or uses the `workspace:write` permission to focus a terminal, open a workspace or show the task list. It doesn’t edit project files, change external tool settings or upload data.

## Install & Settings

Requires **Orca 1.4.291 or later**.

### Install from GitHub

```sh
orca plugin install Yx1aoq1/orca-pixel-office
```

Review the permissions and run the approval command printed by Orca to finish installing.

To install from the app, go to **Settings → Plugins → Add plugin → From a Git URL…** and paste `https://github.com/Yx1aoq1/orca-pixel-office`. Once indexed, you can also search for **Pixel Office** in the [community directory](https://www.onorca.dev/plugins/Yx1aoq1/orca-pixel-office). Approve the requested permissions and open **Pixel Office** in the right sidebar.

### Local development

Clone this repository, then add the directory containing `orca-plugin.json` under **Settings → Plugins → Development folders**. Approve the plugin to load it. Orca reloads the local copy when its files change.

### Plugin settings

| Setting | Default | Description |
| --- | --- | --- |
| `language` | `auto` | Follow the browser language or select `en` or `zh-CN`. Status labels stay in English. |
| `completedRetentionMinutes` | `15` | Minutes to keep finished or failed desks visible. Set to `0` to disable retention. |
| `showTerminalAgents` | `true` | Include terminal agents alongside dispatched Workers. |
| `showIdleStaff` | `false` | Include idle terminals in active projects when terminal agents are enabled. |

### Local checks

Run these commands from the repository root.

```sh
orca plugin validate . --json
orca plugin check . --json
orca plugin test . --json
```

## Credits

- Thanks to [bnhan2710/pixel-hq](https://github.com/bnhan2710/pixel-hq) for the nighttime office design, sidebar layout and desk views that inspired Pixel Office.
- Thanks to [pixel-agents-hq/pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) for the idea of driving character animations with real-time agent activity.
