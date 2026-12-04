include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-gallery-dl
PKG_VERSION:=$(shell TZ=Asia/Shanghai date +%Y%m%d)
PKG_RELEASE:=2
PKG_LICENSE:=MIT
PKG_CONFIG_DEPENDS:=CONFIG_PACKAGE_gallery-dl-preload

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-gallery-dl
  PKGARCH:=all
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=Gallery download Web UI setup
  USERID:=gdl-xdl:gdl-xdl gdl-snare:gdl-snare
  DEPENDS:=+luci-base +rpcd +jshn +flock +uclient-fetch +quickjs +acl
endef

define Package/luci-app-gallery-dl/conffiles
/etc/config/gallery-dl
endef

define Package/gallery-dl-preload
  SECTION:=multimedia
  CATEGORY:=Multimedia
  TITLE:=Preinstalled gallery-dl, xdlwui and Snare for Filogic
  DEPENDS:=@TARGET_mediatek_filogic +luci-app-gallery-dl +python3 +python3-sqlite3 +ffmpeg +ca-bundle +libgcc
endef

define Build/Compile
endef

ifneq ($(CONFIG_PACKAGE_gallery-dl-preload),)
include ./preload/downloads.mk

define Build/Compile
	sh ./preload/stage.sh "$(DL_DIR)" "$(PKG_BUILD_DIR)/preload"
endef
endif

define Package/gallery-dl-preload/install
	$(INSTALL_DIR) $(1)/usr/lib/gallery-dl-preload
	$(CP) $(PKG_BUILD_DIR)/preload/runtime/. $(1)/usr/lib/gallery-dl-preload/
endef

define Package/gallery-dl-preload/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || /etc/init.d/gallery-dl-webui start
exit 0
endef

define Package/luci-app-gallery-dl/install
	$(CP) ./root/* $(1)/
	chmod 0755 $(1)/usr/libexec/rpcd/gallery-dl \
		$(1)/usr/libexec/gallery-dl-install $(1)/etc/init.d/gallery-dl-install \
		$(1)/etc/init.d/gallery-dl-install-yt-dlp $(1)/etc/init.d/gallery-dl-webui \
		$(1)/usr/libexec/gallery-dl-bin/yt-dlp $(1)/usr/libexec/gallery-dl-webui-run
	$(INSTALL_DIR) $(1)/www
	$(CP) ./htdocs/* $(1)/www/
endef

define Package/luci-app-gallery-dl/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache/
	/etc/init.d/rpcd reload 2>/dev/null
	/etc/init.d/gallery-dl-webui enable
	/etc/init.d/gallery-dl-webui start
	# Repair managed Python environments retained across package upgrades.
	[ ! -L /opt/gallery-dl-openwrt/venv ] || /etc/init.d/gallery-dl-install start
}
exit 0
endef

$(eval $(call BuildPackage,luci-app-gallery-dl))
$(eval $(call BuildPackage,gallery-dl-preload))
