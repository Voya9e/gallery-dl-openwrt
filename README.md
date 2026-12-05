# gallery-dl-openwrt

OpenWrt LuCI 插件，用于检测、安装和启动 xdlwui 与 Snare。

| Web 端 | 用途 | 默认入口 |
| --- | --- | --- |
| [xdlwui](https://github.com/Zylanera/xdlwui) | X 帖子、账号媒体和收藏下载 | `http://路由器LAN地址:5000/` |
| [Snare](https://github.com/Voya9e/snare) | 其他受支持平台的下载、任务历史和下载文件管理 | `http://路由器LAN地址:9080/` |

## 编译进 RAX3000M 固件

将本仓库的 `luci-app-gallery-dl/` 作为一个完整的软件包目录加入 OpenWrt 25.12 的 mediatek/filogic 构建树。在固件配置中选中：

```text
CONFIG_PACKAGE_gallery-dl-preload=y
```

这个选项同时选中 LuCI、Python 3.13、SQLite、FFmpeg 和 QuickJS。构建机下载并校验固定版本的 gallery-dl、xdlwui、Snare 和 AArch64/musl Python 依赖，应用 Snare 补丁，并打包匹配的 yt-dlp 与 EJS。Debian/Ubuntu 构建机需要安装 `python3-setuptools python3-wheel patchelf unzip patch`。在全新固件上，两个服务都从固件启动，首次开机无需运行 pip。

预装程序位于 `/usr/lib/gallery-dl-preload`，随固件或同版本的预装 APK 升级。xdlwui 将配置、日志和默认下载写入 `/opt/gallery-dl-openwrt/xdlwui-data`；Snare 使用 `/opt/gallery-dl-openwrt/snare-data`。已有手动配置和已安装的托管 WebUI 优先。只选 `luci-app-gallery-dl` 可继续使用下方的在线安装方式。

## 安装

从 [Releases](https://github.com/Voya9e/gallery-dl-openwrt/releases) 下载 APK，上传至 OpenWrt 25.12 的 `/tmp`。将下例的文件名替换为实际下载的文件名。

```sh
apk add --allow-untrusted /tmp/luci-app-gallery-dl-20261203-r1.apk
```

进入 **服务 → gallery-dl**。插件在后台安装缺失组件。管理员打开页面后可以查看安装进度和服务状态。首次安装需要访问 OpenWrt 软件源、PyPI、GitHub 和 Codeberg。安装失败时，可点击「重新检测」重试。

插件从 Codeberg 安装固定提交的 gallery-dl 源码，并校验归档的 SHA-256。插件更新到新的源码提交时，会在后台升级它管理的 Python 环境。

切换到新的 Python 环境后，插件会保留刚换下来的环境。确认已安装的 Web 界面已监听各自端口后，才清理更早、有托管标记且未被配置或进程引用的环境。服务启动异常时会保留旧环境。

两个网页由 OpenWrt 的 procd 管理。组件装好后立即启动，系统开机时随 LAN 接口启动。网页只监听 `lan` 接口的 IPv4 地址，上游网页没有独立登录保护，因此请在可信的局域网内使用。LuCI 中保存并应用新的端口或下载目录设置后，服务会重新加载。请给两个页面配置不同的端口。

插件管理的组件共用 `/opt/gallery-dl-openwrt/venv`。Snare 安装时检测并补齐 yt-dlp 和 FFmpeg。Snare 的 SQLite 历史、Cookie 和默认下载目录位于 `/opt/gallery-dl-openwrt/snare-data`。手动指定已有的 xdlwui 目录时，运行用户 `gdl-xdl` 需要源码读取权限，以及 `config`、`downloads`、`logs` 的访问和写入权限。自定义 Snare 源码目录需包含本仓库的 OpenWrt 适配，运行用户为 `gdl-snare`。

插件依赖 QuickJS，并通过 Web UI 专用的 yt-dlp 启动脚本启用它。新建和升级插件管理的 Python 环境时，安装器会读取该环境中 yt-dlp 声明的 EJS 版本约束，安装匹配的 `yt-dlp-ejs`。升级插件也会自动检查并修复保留的托管环境。自行指定的 Python 环境需配齐相同依赖。YouTube 要求登录验证时，仍需在任务中选择有效的 Cookie 配置。

升级时会继续读取旧版 `server_port` 作为 Snare 的端口，直至在 LuCI 保存 Snare 设置。旧版 gallery-dl-server 的数据仍在原处。如果曾独立启用 gallery-dl-server 并且仍占用该端口，请停止旧服务或修改 Snare 的端口。既有 xdlwui 的配置、日志和下载继续使用原目录。

## 下载目录

在 **服务 → gallery-dl → 路径与端口设置** 分别填写 xdlwui 和 Snare 的下载目录，然后保存并应用。

| Web 界面 | 留空时的目录 | 目录权限 |
| --- | --- | --- |
| xdlwui | 源码目录下的 `downloads/`，默认是 `/opt/gallery-dl-openwrt/xdlwui/downloads/` | `gdl-xdl` 可读写 |
| Snare | Snare 自身的下载目录，默认是 `/opt/gallery-dl-openwrt/snare-data/downloads/` | `gdl-snare` 可读写 |

使用外接存储时，请先挂载并创建目录。设置生效后，下载和文件浏览都使用新目录，旧文件留在原处。LuCI 设置了 Snare 的目录时，从 LuCI 修改该路径。清空 LuCI 字段后，Snare 恢复使用自己的设置。

保存下载目录时，插件会使用对应服务账号检查目录是否已存在、可读取、可写入和可进入，并记录其挂载点。权限不足时，插件会尝试为对应服务账号自动授权。自动授权适用于 /mnt 或 /media 下已挂载、支持 POSIX ACL 的磁盘中的现有下载子目录，只调整该目录本身。使用其他路径、缺少上级目录的进入权限或文件系统不支持 ACL 时，请先手动授权。服务启动时，如果目标磁盘尚未挂载或目录暂时不可写，会每 5 秒复查并在恢复后自动启动，每分钟记录一次等待原因。等待期间该 Web 界面的端口尚未监听。旧配置中位于 `/mnt/磁盘名/` 或 `/media/磁盘名/` 的路径也会等待对应挂载点。

安装日志可通过 `logread -e gallery-dl-install` 查看。Web 服务日志可通过 `logread -e gallery-dl-webui` 查看。

## Web 界面管理与日志

在 **服务 → gallery-dl** 的组件卡片中，可分别启动、停止、重装和升级 xdlwui 与 Snare。停止只在路由器本次开机期间生效。首次安装失败也可点击重装，插件会保留下载文件、Cookie、数据库和自定义配置。重装或升级可能重建共享 Python 环境，两个服务可能短暂停机。

升级仅安装当前插件锁定并校验过的兼容版本。已安装版本与目标版本相同时，升级按钮不可用。手动配置的外部安装支持启动和停止，可通过原安装方式更新。

点击 **运行日志** 可查看最近的安装与 Web 服务日志。

## xdlwui 下载归档

xdlwui 默认把 X 媒体的下载记录存入 `/opt/gallery-dl-openwrt/xdlwui-data/x-downloads.sqlite3`。同步遇到目标路径上已有的文件时，也会将该媒体补录进归档。数据库保存在插件数据目录，切换媒体下载目录后仍使用同一份归档。

如果之前已在 gallery-dl 配置中指定归档路径或写入事件，xdlwui 会沿用已有设置。启用归档后，已记录的媒体即使被移走或删除，同步时也会跳过。

## 构建

将 `luci-app-gallery-dl` 目录放进 OpenWrt 25.12 SDK 的 `package/`，安装 LuCI feed 的 `luci-base` 后执行。

```sh
printf '%s\n' 'CONFIG_PACKAGE_luci-app-gallery-dl=m' >> .config
make defconfig
make package/luci-app-gallery-dl/compile V=s
```

APK 在 SDK 的 `bin/packages/` 下面。

GitHub Actions 按工作流触发时的北京时间生成版本号。每天从 r1 开始，同一天可以继续增加到 r10、r11 等。例如 2026 年 12 月 3 日第一次构建的版本是 20261203-r1，APK 文件名、Release 标题和标签使用相同版本。失败或取消的构建也会占用编号，重跑同一次构建沿用原编号。

GitHub Actions 每天北京时间 08:17 检查 Codeberg 的 `master`。发现新提交后，先验证源码能安装，再更新锁定的提交和 SHA-256，并构建 OpenWrt APK 预发布包。也可在 [Actions](https://github.com/Voya9e/gallery-dl-openwrt/actions/workflows/sync-upstream.yml) 手动运行 **Sync gallery-dl from Codeberg**。

GitHub Actions 每小时第 37 分钟检查 Voya9e/snare 的 main 分支。发现新提交后，自动下载源码、计算 SHA-256、验证 OpenWrt 补丁和 Python 语法，然后提交新的源码版本及校验值并触发 APK 构建。验证失败会保留当前锁定版本，可在 Actions 中查看原因。也可手动运行 Sync Snare from Voya9e。

GitHub Actions 每小时第 47 分钟检查 Zylanera/xdlwui 的 main 分支。发现新提交后，自动下载源码、计算 SHA-256、检查 Web 界面文件和 Python 语法，然后提交新的源码版本及校验值并触发 APK 构建。验证失败会保留当前版本。也可手动运行 Sync xdlwui from Zylanera。
