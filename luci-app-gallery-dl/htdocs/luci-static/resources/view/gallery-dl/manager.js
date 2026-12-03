'use strict';
'require view';
'require form';
'require rpc';
'require uci';
'require ui';

var callStatus = rpc.declare({
	object: 'gallery-dl',
	method: 'status',
	expect: { '': {} },
	reject: true
});

var callWebUIAction = rpc.declare({
	object: 'gallery-dl',
	method: 'webui_action',
	params: [ 'service', 'action' ],
	expect: { '': {} },
	reject: true
});

var serviceActions = {
	start: '启动',
	stop: '停止',
	reinstall: '重装',
	upgrade: '升级'
};

var callValidateDirectory = rpc.declare({
	object: 'gallery-dl',
	method: 'validate_directory',
	params: [ 'service', 'path' ],
	expect: { '': {} },
	reject: true
});

function validateDownloadOption(option, service, prefix) {
	option.write = function(sectionId, value) {
		return callValidateDirectory(service, value).then(function(result) {
			if (!result.valid)
				throw new Error('下载目录检查失败：' + (result.error || '无法检查目录'));
			uci.set('gallery-dl', sectionId, option.option, value);
			uci.set('gallery-dl', sectionId, prefix + '_download_mount', result.mount);
		});
	};
	option.remove = function(sectionId) {
		uci.unset('gallery-dl', sectionId, option.option);
		uci.unset('gallery-dl', sectionId, prefix + '_download_mount');
	};
}

var callInstall = rpc.declare({
	object: 'gallery-dl',
	method: 'install',
	expect: { accepted: false },
	reject: true
});

var callInstallYtDlp = rpc.declare({
	object: 'gallery-dl',
	method: 'install_yt_dlp',
	params: [ 'environment' ],
	expect: { accepted: false },
	reject: true
});

var canInstall = rpc.declare({
	object: 'session',
	method: 'access',
	params: [ 'scope', 'object', 'function' ],
	expect: { access: false }
});

var installSteps = {
	checking: '检查组件',
	python: '安装 Python 和系统依赖',
	xdlwui: '获取 xdlwui',
	snare: '获取并适配 Snare',
	packages: '安装 Python 应用及依赖',
	webui: '启动 Web 界面'
};

var STYLES = [
	'.gdl-wrap { margin-bottom: 1.25rem; }',
	'.gdl-bar {',
	'  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;',
	'  gap: 0.75rem 1rem; margin-bottom: 1rem;',
	'}',
	'.gdl-bar-title { margin: 0; font-size: 1.05rem; font-weight: 600; }',
	'.gdl-bar-right { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }',
	'.gdl-pill {',
	'  display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.28rem 0.68rem;',
	'  border-radius: 999px; font-size: 0.82rem; font-weight: 500;',
	'  border: 1px solid var(--border-color-medium, rgba(128,128,128,0.22));',
	'  background: var(--background-color-high, rgba(128,128,128,0.06));',
	'}',
	'.gdl-pill-label { opacity: 0.7; }',
	'.gdl-pill-val { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-weight: 600; }',
	'.gdl-grid {',
	'  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));',
	'  gap: 1rem;',
	'}',
	'.gdl-card {',
	'  display: flex; flex-direction: column; justify-content: space-between;',
	'  min-width: 0; border-radius: 10px; padding: 1.1rem 1.2rem;',
	'  border: 1px solid var(--border-color-medium, rgba(128,128,128,0.24));',
	'  background: var(--background-color-high, rgba(128,128,128,0.03));',
	'  transition: border-color 0.18s ease, box-shadow 0.18s ease;',
	'}',
	'.gdl-card:hover {',
	'  border-color: var(--primary, #3b82f6);',
	'  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06);',
	'}',
	'.gdl-card-head {',
	'  display: flex; align-items: flex-start; justify-content: space-between; gap: 0.75rem;',
	'  margin-bottom: 0.9rem;',
	'}',
	'.gdl-app-info { display: flex; align-items: center; gap: 0.7rem; min-width: 0; }',
	'.gdl-app-icon {',
	'  width: 36px; height: 36px; border-radius: 8px; flex-shrink: 0;',
	'  display: flex; align-items: center; justify-content: center;',
	'  background: rgba(59, 130, 246, 0.12); color: var(--primary, #2563eb);',
	'}',
	'.gdl-app-name { margin: 0; font-size: 1.02rem; font-weight: 600; line-height: 1.25; overflow-wrap: anywhere; }',
	'.gdl-app-desc { margin: 0.15rem 0 0; font-size: 0.82rem; opacity: 0.72; }',
	'.gdl-badge {',
	'  display: inline-flex; align-items: center; gap: 0.35rem; flex-shrink: 0;',
	'  padding: 0.22rem 0.6rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600;',
	'}',
	'.gdl-badge-ok { background: rgba(16, 185, 129, 0.14); color: #059669; }',
	'.gdl-badge-miss { background: rgba(245, 158, 11, 0.14); color: #d97706; }',
	'.gdl-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }',
	'.gdl-meta { display: flex; flex-direction: column; gap: 0.55rem; margin-bottom: 0.95rem; }',
	'.gdl-meta-row { display: flex; flex-direction: column; gap: 0.2rem; }',
	'.gdl-meta-label { font-size: 0.76rem; opacity: 0.65; letter-spacing: 0.02em; }',
	'.gdl-code {',
	'  display: block; padding: 0.38rem 0.6rem; border-radius: 6px; font-size: 0.82rem;',
	'  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;',
	'  background: rgba(128, 128, 128, 0.09); word-break: break-all; line-height: 1.4;',
	'}',
	'.gdl-card-foot {',
	'  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;',
	'  padding-top: 0.75rem; border-top: 1px solid var(--border-color-low, rgba(128,128,128,0.16));',
	'}',
	'.gdl-version { font-size: 0.82rem; opacity: 0.75; }',
	'.gdl-yt { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 1rem; }',
	'.gdl-yt code { overflow-wrap: anywhere; }',
	'.gdl-yt[hidden], .gdl-yt [hidden] { display: none; }',
	'.gdl-btn-open {',
	'  display: inline-flex; align-items: center; gap: 0.35rem;',
	'  text-decoration: none !important; font-weight: 500; margin-left: auto;',
	'}',
	'.gdl-error {',
	'  margin-bottom: 1rem; padding: 0.85rem 1rem; border-radius: 8px; font-size: 0.88rem;',
	'  background: rgba(239, 68, 68, 0.12); color: #dc2626;',
	'  border: 1px solid rgba(239, 68, 68, 0.28);',
	'}'
].join('\n');

function injectStyles() {
	if (document.getElementById('gallery-dl-manager-styles'))
		return;
	var style = document.createElement('style');
	style.id = 'gallery-dl-manager-styles';
	style.textContent = STYLES;
	document.head.appendChild(style);
}

function webUrl(port, address) {
	var url = new URL(window.location.href);
	url.protocol = 'http:';
	url.port = port;
	if (address)
		url.hostname = address;
	url.pathname = '/';
	url.search = '';
	url.hash = '';
	return url.href;
}

function makeIcon(svgPath) {
	var ns = 'http://www.w3.org/2000/svg';
	var svg = document.createElementNS(ns, 'svg');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('width', '18');
	svg.setAttribute('height', '18');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '2');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	var p = document.createElementNS(ns, 'path');
	p.setAttribute('d', svgPath);
	svg.appendChild(p);
	return svg;
}

function serviceCard(name, description, iconPath, state, port, address, onAction, busy) {
	state = state || {};
	var installed = state.installed === true;
	var detectionFailed = state.installed == null;
	var running = state.running === true;
	var targetUrl = webUrl(state.port || port, address);

	var available = {
		start: installed && !running,
		stop: running,
		reinstall: state.manageable,
		upgrade: state.upgrade
	};

	var controls = onAction ? E('div', {
		'style': 'display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:.5rem'
	}, Object.keys(serviceActions).map(function(action) {
		var button = E('button', { 'type': 'button', 'class': 'btn cbi-button' },
			serviceActions[action]);
		button.disabled = busy || !available[action];
		if (action === 'upgrade' && !available[action])
			button.title = '没有可用的兼容升级';
		button.addEventListener('click', function() {
			onAction(name.toLowerCase(), action);
		});
		return button;
	})) : '';

	return E('div', { 'class': 'gdl-card' }, [
		E('div', {}, [
			E('div', { 'class': 'gdl-card-head' }, [
				E('div', { 'class': 'gdl-app-info' }, [
					E('div', { 'class': 'gdl-app-icon' }, [makeIcon(iconPath)]),
					E('div', {}, [
						E('h4', { 'class': 'gdl-app-name' }, name),
						E('p', { 'class': 'gdl-app-desc' }, description)
					])
				]),
				E('span', {
					'class': 'gdl-badge ' + (running ? 'gdl-badge-ok' : detectionFailed ? '' : 'gdl-badge-miss')
				}, [
					E('span', { 'class': 'gdl-dot' }),
					running ? '运行中' : installed ? '已安装 · 未运行' : detectionFailed ? '状态未知' : '未安装'
				])
			]),
			E('div', { 'class': 'gdl-meta' }, [
				E('div', { 'class': 'gdl-meta-row' }, [
					E('span', { 'class': 'gdl-meta-label' }, '检测路径'),
					E('code', { 'class': 'gdl-code' }, state.path || '—')
				]),
				E('div', { 'class': 'gdl-meta-row' }, [
					E('span', { 'class': 'gdl-meta-label' }, '网页入口'),
					E('code', { 'class': 'gdl-code' }, targetUrl)
				])
			])
		]),
		controls,
		E('div', { 'class': 'gdl-card-foot' }, [
			state.version ? E('span', { 'class': 'gdl-version' }, '版本 ' + state.version) : '',
			E('a', {
				'class': 'btn cbi-button gdl-btn-open ' + (running ? 'cbi-button-action' : ''),
				'href': targetUrl,
				'target': '_blank',
				'rel': 'noopener noreferrer'
			}, running ? '打开 Web UI ↗' : '尝试打开 ↗')
		])
	]);
}

function renderEnvPills(pillsWrap, status) {
	while (pillsWrap.firstChild)
		pillsWrap.removeChild(pillsWrap.firstChild);
	if (!status)
		return;
	pillsWrap.appendChild(E('span', { 'class': 'gdl-pill' }, [
		E('span', { 'class': 'gdl-pill-label' }, 'Python'),
		E('span', { 'class': 'gdl-pill-val' }, status.python || '未检测到')
	]));
	pillsWrap.appendChild(E('span', { 'class': 'gdl-pill' }, [
		E('span', { 'class': 'gdl-pill-label' }, 'gallery-dl'),
		E('span', { 'class': 'gdl-pill-val' }, status.gallery_dl || '版本未知')
	]));
}

function renderStatusBody(container, pillsWrap, status, settings, onAction, busy) {
	renderEnvPills(pillsWrap, status);

	while (container.firstChild)
		container.removeChild(container.firstChild);

	if (!status) {
		container.appendChild(E('div', { 'class': 'gdl-error', 'role': 'status' },
			'无法读取安装状态，请检查 rpcd 服务是否正常运行后点击“重新检测”。'));
	}
	status = status || {};

	container.appendChild(E('div', { 'class': 'gdl-grid' }, [
		serviceCard(
			'xdlwui',
			'X 帖子、账号媒体与收藏下载',
			'M4 4l11.733 16h4.267l-11.733 -16z M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772',
			status.xdlwui,
			settings.xdl_port || '5000',
			status.address, onAction, busy
		),
		serviceCard(
			'Snare',
			'其他平台下载、任务历史与文件管理',
			'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
			status.snare,
			settings.snare_port || settings.server_port || '9080',
			status.address, onAction, busy
		)
	]));
	container.appendChild(E('p', { 'class': 'cbi-section-descr' },
		'停止仅在本次开机期间生效。重装可修复安装失败，升级使用插件已验证的版本。'));
}

function validDirectory(section, value) {
	return !value || value.charAt(0) === '/' || '请输入绝对路径';
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('gallery-dl'),
			callStatus().catch(function() { return null; }),
			canInstall('ubus', 'gallery-dl', 'install').catch(function() { return false; }),
			canInstall('ubus', 'gallery-dl', 'install_yt_dlp').catch(function() { return false; }),
			canInstall('ubus', 'gallery-dl', 'webui_action').catch(function() { return false; })
		]);
	},

	render: function(data) {
		injectStyles();

		var status = data[1];
		var map = new form.Map('gallery-dl', 'gallery-dl',
			'gallery-dl is a command-line program to download image galleries and collections from several image hosting sites.');
		var section = map.section(form.NamedSection, 'main', 'settings', '路径与端口设置');

		var option = section.option(form.Value, 'xdl_dir', 'xdlwui 源码目录',
			'包含 app.py、templates 和 static 的绝对路径。留空时检查常用目录。');
		option.placeholder = '/opt/xdlwui';
		option.validate = validDirectory;

		option = section.option(form.Value, 'snare_dir', 'Snare 源码目录',
			'可填写已做 OpenWrt 适配的 Snare 源码目录。留空时使用自动安装的版本。');
		option.placeholder = '/opt/gallery-dl-openwrt/snare';
		option.validate = validDirectory;

		option = section.option(form.Value, 'python_env', 'Python 虚拟环境目录',
			'为已有独立安装指定虚拟环境。LuCI 自动安装的 Web 端使用插件管理的环境。');
		option.placeholder = '/opt/gallery-dl/venv';
		option.validate = validDirectory;

		option = section.option(form.Value, 'xdl_download_dir', 'xdlwui 下载目录',
			'填写已存在、gdl-xdl 用户可读写的绝对路径。留空时使用 xdlwui 源码目录下的 downloads。');
		option.placeholder = '/mnt/sda1/xdlwui-downloads';
		option.validate = validDirectory;
		validateDownloadOption(option, 'xdlwui', 'xdl');

		option = section.option(form.Value, 'snare_download_dir', 'Snare 下载目录',
			'填写已存在、gdl-snare 用户可读写的绝对路径。设置后以 LuCI 为准，留空时使用 Snare 自己的下载目录。');
		option.placeholder = '/mnt/sda1/snare-downloads';
		option.validate = validDirectory;
		validateDownloadOption(option, 'snare', 'snare');

		option = section.option(form.Value, 'xdl_port', 'xdlwui 网页端口');
		option.datatype = 'range(1024,65535)';
		option.default = '5000';
		option.rmempty = false;

		var xdlPortOption = option;
		option = section.option(form.Value, 'snare_port', 'Snare 网页端口');
		option.datatype = 'range(1024,65535)';
		option.default = uci.get('gallery-dl', 'main', 'server_port') || '9080';
		option.rmempty = false;
		option.validate = function(sectionId, value) {
			return Number(value) !== Number(xdlPortOption.formvalue(sectionId)) ||
				'两个 Web 界面需要使用不同的端口';
		};

		return map.render().then(function(node) {
			var statusBody = E('div', {});
			var installNotice = E('p', { 'role': 'status' });
			var actionNotice = E('div', { 'role': 'status' });
			var actionPending = false;
			var currentStatus = status;
			var pollTimer;
			var lastYtRequest;
			var ytRequestPending = false;
			var ytState = E('span', { 'role': 'status' });
			var ytEnv = E('code', {});
			var ytRow = E('div', { 'class': 'gdl-yt' }, [E('strong', {}, 'yt-dlp'), ytState, ytEnv]);
			var pillsWrap = E('div', { 'style': 'display: contents;' });
			var refreshBtn = E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-apply'
			}, '重新检测');

			function pollStatus(delay) {
				window.clearTimeout(pollTimer);
				pollTimer = window.setTimeout(function() {
					if (installNotice.isConnected)
						checkStatus(false, false);
				}, delay);
			}

			function renderYtDlp(ytJob, needsBase) {
				ytRow.hidden = !ytJob;
				if (!ytJob)
					return;
				ytEnv.textContent = ytJob.environment || '';
				ytEnv.hidden = !ytJob.environment;
				if (ytJob.installed && lastYtRequest === ytJob.environment)
					lastYtRequest = undefined;
				if (!ytJob.environment)
					ytState.textContent = '当前 Python 环境不可用';
				else if (ytJob.installed)
					ytState.textContent = ytJob.version ? '已安装 ' + ytJob.version : '已安装';
				else if (ytJob.state === 'running')
					ytState.textContent = '正在安装…';
				else if (ytJob.state === 'failed' || lastYtRequest === ytJob.environment)
					ytState.textContent = '安装未完成，点击“重新检测”可重试';
				else if (needsBase && data[3] && ytJob.installable)
					ytState.textContent = '等待基础组件安装完成';
				else
					ytState.textContent = ytJob.installable ? '未安装' : '未安装，请在此虚拟环境中手动安装';
			}

			function manageWebUI(service, action) {
				if (actionPending)
					return;
				actionPending = true;
				renderDetection(currentStatus);
				actionNotice.textContent = '正在请求' + serviceActions[action] + '…';
				callWebUIAction(service, action).then(function(result) {
					actionNotice.textContent = result.accepted ? '已提交' + serviceActions[action] + '请求。' :
						(result.error || '操作失败，请查看运行日志。');
				}, function() {
					actionNotice.textContent = '操作失败，请查看运行日志。';
				}).finally(function() {
					actionPending = false;
					checkStatus(false, false).then(function() { pollStatus(1000); });
				});
			}

			function renderDetection(result) {
				currentStatus = result;
				window.clearTimeout(pollTimer);
				var job = result ? (result.installation || {}) : {};
				var ytJob = result && result.yt_dlp;
				renderStatusBody(statusBody, pillsWrap, result,
					uci.get('gallery-dl', 'main') || {}, data[4] && manageWebUI,
					actionPending || job.state === 'running' || (ytJob && ytJob.state === 'running'));
				var step = installSteps[job.stage] || '检查组件';
				renderYtDlp(ytJob, result && result.needs_install);
				if (job.state === 'running' || (ytJob && ytJob.state === 'running'))
					pollStatus(2000);
				if (job.state === 'running') {
					installNotice.textContent = '正在安装：' + step;
				} else if (job.state === 'failed') {
					installNotice.textContent = '安装失败：' + step +
						'。可用对应 Web UI 的“重装”重试，详情见运行日志。';
				} else if (job.state === 'done' && !result.needs_install) {
					installNotice.textContent = '组件已安装。网页入口及当前服务状态如下。';
				} else {
					installNotice.textContent = '';
				}
			}

			function installIfMissing(result, retry) {
				if (!data[2] || !result || !result.needs_install)
					return;
				var state = (result.installation || {}).state;
				if (state === 'running' || (state === 'failed' && !retry))
					return;

				installNotice.textContent = '正在启动安装任务…';
				return callInstall().then(function(accepted) {
					if (!accepted)
						return checkStatus(false, false).then(function(current) {
							if (current && current.needs_install)
								installNotice.textContent = '无法启动安装任务，请点击“重新检测”重试。';
						});
					pollStatus(1000);
				}).catch(function() {
					installNotice.textContent = '无法启动安装任务，请点击“重新检测”重试。';
				});
			}

			function installYtDlpIfMissing(ytJob, retry) {
				if (ytRequestPending || !data[3] || !ytJob || !ytJob.environment ||
				    !ytJob.installable || ytJob.installed)
					return;
				if (!retry && (ytJob.state === 'failed' || lastYtRequest === ytJob.environment))
					return;

				lastYtRequest = ytJob.environment;
				ytRequestPending = true;
				ytState.textContent = '正在启动安装…';
				return callInstallYtDlp(ytJob.environment).then(function(accepted) {
					if (!accepted)
						return callStatus().catch(function() { return null; }).then(renderDetection);
					pollStatus(1000);
				}).catch(function() {
					ytState.textContent = '无法启动安装，请重新检测后重试';
				}).finally(function() {
					ytRequestPending = false;
				});
			}

			function installDetectedComponents(result, installBase, retry) {
				if (!result || (result.installation || {}).state === 'running' ||
				    (result.yt_dlp || {}).state === 'running')
					return;
				if (result.needs_install) {
					if (installBase)
						return installIfMissing(result, retry);
					return;
				}
				return installYtDlpIfMissing(result.yt_dlp, retry);
			}

			function checkStatus(installBase, retry) {
				return callStatus().catch(function() { return null; }).then(function(result) {
					renderDetection(result);
					return Promise.resolve(installDetectedComponents(result, installBase, retry)).then(function() {
						return result;
					});
				});
			}

			refreshBtn.addEventListener('click', function() {
				refreshBtn.disabled = true;
				refreshBtn.textContent = '检测中...';
				statusBody.setAttribute('aria-busy', 'true');
				window.clearTimeout(pollTimer);
				checkStatus(true, true).finally(function() {
					statusBody.removeAttribute('aria-busy');
					refreshBtn.disabled = false;
					refreshBtn.textContent = '重新检测';
				});
			});

			renderDetection(status);
			installDetectedComponents(status, true, false);

			var panel = E('section', { 'class': 'cbi-section gdl-wrap' }, [
				E('div', { 'class': 'gdl-bar' }, [
					E('h3', { 'class': 'gdl-bar-title' }, 'Web 界面状态'),
					E('div', { 'class': 'gdl-bar-right' }, [pillsWrap, refreshBtn, E('a', { 'class': 'btn cbi-button', 'href': L.url('admin/services/gallery-dl/logs') }, '运行日志')])
				]),
				installNotice,
				actionNotice,
				ytRow,
				statusBody
			]);

			var firstSection = node.querySelector('.cbi-section');
			if (firstSection)
				firstSection.before(panel);
			else
				node.appendChild(panel);
			return node;
		});
	}
});
