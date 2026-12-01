# gallery-dl-openwrt

OpenWrt LuCI 插件，用于检测已有的 xdlwui 和 gallery-dl-server，并从统一页面打开两套网页。

| Web 端 | 用途 | 默认入口 |
| --- | --- | --- |
| [xdlwui](https://github.com/Zylanera/xdlwui) | X 内容与收藏下载 | `http://路由器IP:5000/` |
| [gallery-dl-server](https://github.com/qx6ghqkz/gallery-dl-server) | 其他受支持平台的下载 | `http://路由器IP:9080/gallery-dl` |

## 安装

在 OpenWrt 25.12 上传编译输出的 APK，然后执行：

```sh
apk add --allow-untrusted /tmp/luci-app-gallery-dl-0.1.0-r1.apk
```

进入 **服务 → gallery-dl**。系统会按常用路径探测两个 Web 端的现有文件，也可以填写实际的源码目录、可执行文件路径或 Python 虚拟环境目录。

此包安装 LuCI 页面和只读检测 RPC。两个 Web 端的安装、运行、Cookie、下载排程和日志由各自的上游应用负责。LuCI 页面中的端口只用于产生访问链接，安装状态按文件或可执行入口判断。Web 服务是否已启动需要通过其网页入口确认。

## 构建

将 `luci-app-gallery-dl` 目录放进 OpenWrt 25.12 SDK 的 `package/`，安装 LuCI feed 的 `luci-base` 后执行：

```sh
printf '%s\n' 'CONFIG_PACKAGE_luci-app-gallery-dl=m' >> .config
make defconfig
make package/luci-app-gallery-dl/compile V=s
```

APK 在 SDK 的 `bin/packages/` 下面。
