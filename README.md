# gallery-dl-openwrt

OpenWrt LuCI 插件，用于检测和安装 xdlwui 与 gallery-dl-server，并从统一页面打开两套网页。

| Web 端 | 用途 | 默认入口 |
| --- | --- | --- |
| [xdlwui](https://github.com/Zylanera/xdlwui) | X 内容与收藏下载 | `http://路由器IP:5000/` |
| [gallery-dl-server](https://github.com/qx6ghqkz/gallery-dl-server) | 其他受支持平台的下载 | `http://路由器IP:9080/gallery-dl` |

## 安装

从 [Releases](https://github.com/Voya9e/gallery-dl-openwrt/releases) 下载 APK，上传至 OpenWrt 25.12 的 `/tmp`。将下例的文件名替换为实际下载的文件名：

```sh
apk add --allow-untrusted /tmp/luci-app-gallery-dl-0.1.0-r1.apk
```

进入 **服务 → gallery-dl**。有管理权限的用户打开页面后，系统会检测现有组件，并在后台安装缺失项。安装进度显示在页面顶部，失败后可以点击「重新检测」重试。安装时路由器需要访问 OpenWrt 软件源、PyPI 和 GitHub。

Python 和系统依赖来自 OpenWrt 软件源。自动安装的应用位于 `/opt/gallery-dl-openwrt`，共用该目录下的 `venv`。检测到既有安装时会保留，并可在 LuCI 填写自定义路径供检测使用。

LuCI 同时显示当前 Python 环境的 yt-dlp 状态。配置了虚拟环境时会检查该环境，否则优先检查插件管理的环境，其次检查系统 Python。基础组件安装完成后，管理员打开页面或重新检测时，插件会自动为缺少 yt-dlp 的插件管理环境或系统 Python 启动安装。环境里已有 yt-dlp 时直接复用，包括 gallery-dl-server 通过 pip 装好的依赖。失败后可点击「重新检测」重试。自定义环境可通过该环境的 Python 执行 `-m pip install yt-dlp`。

安装完成后，按两个 Web 端的上游说明启动服务。通过插件安装时，xdlwui 的源码目录为 `/opt/gallery-dl-openwrt/xdlwui`，解释器为 `/opt/gallery-dl-openwrt/venv/bin/python`。运行 gallery-dl-server 时可用同一个解释器执行 `-m gallery_dl_server`。LuCI 中的端口用于生成网页访问链接。安装日志可通过 `logread -e gallery-dl-install` 查看。

## 构建

将 `luci-app-gallery-dl` 目录放进 OpenWrt 25.12 SDK 的 `package/`，安装 LuCI feed 的 `luci-base` 后执行：

```sh
printf '%s\n' 'CONFIG_PACKAGE_luci-app-gallery-dl=m' >> .config
make defconfig
make package/luci-app-gallery-dl/compile V=s
```

APK 在 SDK 的 `bin/packages/` 下面。
