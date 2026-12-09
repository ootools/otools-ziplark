# 宿主统一右键菜单注册中心（contextMenu）协议

插件可在 `plugin.json` 声明一组系统文件管理器右键动作。宿主在启动期扫描所有
enabled 插件的声明，向 OS 注册对应动词；用户右键符合条件的文件时，宿主拉起
目标插件并同时投递「文件列表」与「动作意图」，插件据此自动执行。

## 1. manifest 声明

```jsonc
"contextMenu": [
  {
    "id": "extract-here",          // 动作标识，插件内唯一，[a-z0-9_-]，<=64
    "label": "Extract here",        // 英文标题（必填）
    "labelCN": "解压到当前位置",     // 中文标题，可选
    "accepts": ["zip", "rar", "7z"],// 扩展名白名单（小写不带点）；["*"] 表示任意文件
    "multi": false                  // 是否接受多选文件，默认 false
  }
]
```

- `accepts` 为空/缺省时回退到插件的 `fileAssociations` 扩展名集合。
- `id` 会被编码进 OS 命令，必须是安全标识符。

## 2. OS 注册

宿主为每个 `(pluginUuid, actionId, ext)` 组合注册一个右键动词：

- **Windows**：`HKCR\SystemFileAssociations\.zip\shell\otools.<pluginUuid>.<actionId>\command`
  = `"<exe>" --otools-context="<pluginUuid>|<actionId>" "%1"`（多选时 `%*`）
- **Linux**：`otools.desktop` 的 `Actions=` + `[Desktop Action ...]`，`Exec=otools --otools-context=... %F`，
  `MimeType` 由扩展名推导
- **macOS**：为每个动作生成 Automator Quick Action `.workflow`，绑定对应 UTI / 或 Accepts files or folders

注册在系统启动时执行（与 `plugin_package_assoc::initialize` 同批），产物写入用户级目录，
不写系统目录、不抢系统默认程序。

## 3. 点击 → 拉起 → 投递（宿主侧）

OS 启动宿主时 argv 含一个特殊 token：

```
otools --otools-context="<pluginUuid>|<actionId>" "/path/a.zip" ["/path/b.zip"...]
```

`file_open::handle_process_argv` 识别该 token：

1. 解析出 `(pluginUuid, actionId)`，校验均为安全标识符；
2. 构造 deep-link `otools://plugin/<pluginUuid>/panel?contextAction=<actionId>` 并走
   `dispatch_deep_link`（进入 mailbox，等插件 bind 后投递）；
3. 其余文件路径走既有 `dispatch_file_open`（fileBindings 路由 → 插件队列）。

动作意图与文件走**两条既有通道**，互不改写对方的数据结构 → 零破坏现有插件。

## 4. 插件侧消费

插件同时监听两个 SDK API（均已存在，无需改 SDK）：

```js
// 动作意图：action === 'panel' 且 params.contextAction[0] === 'extract-here'
window.otools.deepLinks.onOpen((link) => { /* 记住 actionId */ });

// 文件列表：path/name/ext
window.otools.onOtoolsOpenFile((files) => { /* 结合 actionId 执行 */ });
```

ziplark 的实现见 `shell/context-menu.js`。配对策略：先到的先暂存，两条都到齐后执行；
5 秒超时则忽略动作意图，按普通「打开文件」处理。
