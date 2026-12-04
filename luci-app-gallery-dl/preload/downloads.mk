# Share upstream pins with the on-device installer and upstream sync workflow.
pin = $(shell sed -n 's/^$(1)=//p' root/usr/libexec/gallery-dl-common)

define register_download
  define Download/$(1)
    FILE:=$(1)
    URL:=$(2)
    URL_FILE:=$(3)
    HASH:=$(4)
  endef
  $$(eval $$(call Download,$(1)))
endef

gallery_rev:=$(call pin,GDL_REVISION)
xdl_rev:=$(call pin,GDL_XDL_REVISION)
snare_rev:=$(call pin,GDL_SNARE_REVISION)

$(eval $(call register_download,gallery-dl-$(gallery_rev).tar.gz,https://codeberg.org/mikf/gallery-dl/archive,$(gallery_rev).tar.gz,$(call pin,GDL_SOURCE_SHA256)))
$(eval $(call register_download,xdlwui-$(xdl_rev).tar.gz,https://codeload.github.com/Zylanera/xdlwui/tar.gz,$(xdl_rev),$(call pin,GDL_XDL_SHA256)))
$(eval $(call register_download,snare-$(snare_rev).tar.gz,https://codeload.github.com/jermsmit/snare/tar.gz,$(snare_rev),$(call pin,GDL_SNARE_SHA256)))

wheel_download = $(call register_download,$(notdir $(1)),$(patsubst %/,%,$(dir $(1))),$(notdir $(1)),$(2))
wheel_records:=$(shell awk '{print $$1 "@" $$2}' preload/wheels.lock)
$(foreach record,$(wheel_records),$(eval $(call wheel_download,$(word 1,$(subst @, ,$(record))),$(word 2,$(subst @, ,$(record))))))
