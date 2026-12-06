'use strict';
'require view';
'require form';
'require rpc';
'require poll';
'require uci';

const actions = { start: '启动', stop: '停止', reinstall: '重装', upgrade: '升级' };
const stages = {
	checking: '检查组件', python: '安装 Python 和系统依赖', xdlwui: '获取 xdlwui',
	snare: '获取并适配 Snare', packages: '安装 Python 应用及依赖',
	webui: '启动 Web 界面', youtube_runtime: '配置 QuickJS 和 yt-dlp EJS'
};

function declare(method, params, expect) {
	return rpc.declare({ object: 'gallery-dl', method, params, expect, reject: true });
}

const statusRPC = declare('status', [], { '': {} });
const installRPC = declare('install', [], { accepted: false });
const ytRPC = declare('install_yt_dlp', ['environment'], { accepted: false });
const actionRPC = declare('webui_action', ['service', 'action'], { '': {} });
const grantDirectoryRPC = declare('grant_directory', ['service', 'path'], { '': {} });
const logsRPC = declare('logs', [], { log: '' });
const access = rpc.declare({
	object: 'session', method: 'access', params: ['scope', 'object', 'function'],
	expect: { access: false }
});

const styles = `
.gd-manager { --gd-line: var(--border-color-medium, rgba(128,128,128,.38)); }
.gd-intro h2 { margin: 0 0 .45rem; font-size: 1.2rem; font-weight: 700; }
.gd-intro p { margin: .2rem 0 0; line-height: 1.6; opacity: .9; }
.gd-toolbar,.gd-actions,.gd-heading,.gd-status-line,.gd-toolbar-actions { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; }
.gd-toolbar,.gd-heading { justify-content:space-between; }
.gd-toolbar { margin-bottom:.85rem; }
.gd-toolbar h3,.gd-heading h4 { margin:0; }
.gd-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr)); gap:1rem; }
.gd-card { min-width:0; padding:.9rem 1rem; border:1px solid var(--gd-line); border-radius:.65rem; }
.gd-card p { margin:.45rem 0; }
.gd-card code { overflow-wrap:anywhere; }
.gd-state-text { font-weight:700; }
.gd-state-text[data-tone="ok"] { color:#16a34a; }
.gd-state-text[data-tone="warn"] { color:#b45309; }
.gd-state-text[data-tone="error"] { color:#dc2626; }
.gd-badge { border:1px solid var(--gd-line); border-radius:1rem; padding:.14rem .55rem; font-size:.85em; }
.gd-badge[data-tone="ok"] { border-color:#389171; background:rgba(56,145,113,.12); }
.gd-badge[data-tone="warn"] { border-color:#ac7929; background:rgba(172,121,41,.12); }
.gd-badge[data-tone="error"] { border-color:#c65757; background:rgba(198,87,87,.12); }
.gd-facts { display:grid; gap:.45rem; margin:.7rem 0 0; }
.gd-fact { display:flex; justify-content:space-between; flex-wrap:wrap; gap:.25rem .6rem; border-top:1px solid var(--gd-line); padding-top:.4rem; }
.gd-fact dd { margin:0; overflow-wrap:anywhere; min-width:0; }
.gd-actions { margin-top:.75rem; }
.gd-notice { margin:.55rem 0; }
.gd-env-strip { display:flex; flex-wrap:wrap; gap:.65rem 1.25rem; margin:0 0 .9rem; padding:.75rem 1rem; border:1px solid var(--gd-line); border-radius:.65rem; font-size:.92em; }
.gd-env-item { display:inline-flex; align-items:center; gap:.45rem; flex-wrap:wrap; }
.gd-env-label { opacity:.8; }
.gd-logs-field { display:block !important; padding:.35rem 0 0 !important; border-top:none !important; }
.gd-log-tools { display:flex; flex-wrap:wrap; align-items:center; gap:.65rem; margin:.5rem 0 .75rem; }
.gd-log-tools label { display:inline-flex; flex-wrap:wrap; align-items:center; gap:.35rem; }
.gd-log-tools input[type="search"] { max-width:100%; }
.gd-log-output { box-sizing:border-box; min-height:16rem; max-height:60vh; overflow:auto;
	white-space:pre-wrap; overflow-wrap:anywhere; margin-top:.65rem; padding:.85rem;
	border:1px solid var(--gd-line); border-radius:.65rem; }
.gd-manager [hidden] { display:none !important; }`;

function button(label, onClick) {
	const element = E('button', { type: 'button', class: 'btn cbi-button cbi-button-action' }, label);
	element.addEventListener('click', onClick);
	return element;
}

function badge(element, label, tone) {
	element.textContent = label;
	element.dataset.tone = tone || '';
}

function webURL(port) {
	const host = window.location.hostname;
	const address = host.includes(':') && !host.startsWith('[') ? '[' + host + ']' : host;
	return 'http://' + address + ':' + port + '/';
}

function fact(label, value) {
	return E('div', { class: 'gd-fact' }, [E('dt', {}, label), E('dd', {}, value)]);
}

function serviceCard(id, name, description, onAction) {
	const status = E('span', { class: 'gd-state-text' });
	const path = E('code');
	const version = E('span');
	const port = E('span');
	const open = E('a', {
		class: 'btn cbi-button cbi-button-action', target: '_blank', rel: 'noopener noreferrer'
	}, '打开 Web UI');
	const buttons = Object.keys(actions).map(action => button(actions[action], () => onAction(id, action)));
	const node = E('article', { class: 'gd-card' }, [
		E('div', { class: 'gd-heading' }, [
			E('div', { class: 'gd-status-line' }, [E('h4', {}, name), status]),
			open
		]),
		E('p', {}, description),
		E('dl', { class: 'gd-facts' }, [
			fact('源码目录', path), fact('版本', version), fact('端口', port)
		]),
		E('div', { class: 'gd-actions' }, buttons)
	]);

	return {
		node,
		update(state, allowed, busy, active) {
			const ready = state && state.running === true;
			const installed = state && state.installed === true;
			const validPort = state && Number.isInteger(state.port) && state.port > 0 && state.port <= 65535;
			badge(status, ready ? '运行中' : installed ? '已停止' : state ? '未安装' : '状态未知',
				ready ? 'ok' : state ? 'warn' : '');
			path.textContent = state && state.path || '—';
			version.textContent = state && state.version || '—';
			port.textContent = validPort ? state.port : '—';
			open.hidden = !ready || !validPort;
			if (!open.hidden)
				open.href = webURL(state.port);
			else
				open.removeAttribute('href');
			const enabled = [
				installed && !ready, ready,
				state && state.manageable === true, state && state.upgrade === true
			];
			Object.keys(actions).forEach((action, index) => {
				const control = buttons[index];
				control.hidden = !allowed;
				control.disabled = busy || !enabled[index];
				control.textContent = actions[action] + (active === action ? '中…' : '');
				control.setAttribute('aria-busy', String(active === action));
				control.title = action === 'upgrade' && !enabled[index] ? '暂无可用的兼容升级' : '';
			});
		}
	};
}

async function copyText(text) {
	if (navigator.clipboard && window.isSecureContext) {
		try {
			await navigator.clipboard.writeText(text);
			return;
		} catch (_) {
			// LuCI may be served over HTTP or lack clipboard permission.
		}
	}
	const previous = document.activeElement;
	const field = E('textarea', { readonly: '', style: 'position:fixed;left:-9999px;top:0' });
	field.value = text;
	document.body.appendChild(field);
	try {
		field.select();
		if (!document.execCommand('copy'))
			throw new Error('Copy failed');
	} finally {
		field.remove();
		previous?.focus();
	}
}

function createLogViewer() {
	let raw = '';
	let shown = '';
	let paused = false;
	let loading = null;
	let loadedOnce = false;
	let generation = 0;
	let issue = '';

	const service = E('select', { class: 'cbi-input-select' }, [
		E('option', { value: '' }, '全部'),
		E('option', { value: 'install' }, 'gallery-dl-install'),
		E('option', { value: 'webui' }, 'gallery-dl-webui')
	]);
	const keyword = E('input', {
		type: 'search', class: 'cbi-input-text', placeholder: '筛选日志内容'
	});
	const autoscroll = E('input', { type: 'checkbox', checked: '' });
	const output = E('pre', { class: 'gd-log-output', tabindex: '0', 'aria-label': '日志内容' });
	const state = E('p', { role: 'status' });
	const copied = E('span', { role: 'status' });
	const refresh = button('立即刷新', () => load());
	const pause = button('暂停刷新', () => {
		paused = !paused;
		generation++;
		pause.textContent = paused ? '继续刷新' : '暂停刷新';
		pause.setAttribute('aria-pressed', String(paused));
		paint();
		if (!paused)
			load();
	});
	pause.setAttribute('aria-pressed', 'false');
	const copy = button('复制日志', async () => {
		try {
			await copyText(shown);
			copied.textContent = '已复制当前显示的日志。';
		} catch (_) {
			copied.textContent = '复制失败，请在日志框中选中文本并手动复制。';
		}
	});
	const node = E('div', {}, [
		E('div', { class: 'gd-log-tools' }, [
			E('label', {}, ['服务', service]),
			E('label', {}, ['关键字', keyword]),
			E('label', {}, [autoscroll, '自动滚动']),
			refresh, pause, copy, copied
		]),
		state, output
	]);

	function paint() {
		const needle = keyword.value.trim().toLowerCase();
		const lines = raw ? raw.split('\n').filter(line => {
			const tag = line.match(/(?:^|\s)gallery-dl-(install(?:-yt-dlp)?|webui(?:-run)?)(?:\[\d+\])?:/);
			return (!service.value || (tag && tag[1].startsWith(service.value))) &&
				(!needle || line.toLowerCase().includes(needle));
		}) : [];
		shown = lines.join('\n');
		const content = shown || (raw ? '没有匹配的日志。' : '暂无日志。');
		const previousOffset = output.scrollTop;
		if (output.textContent !== content)
			output.textContent = content;
		output.scrollTop = autoscroll.checked ? output.scrollHeight : previousOffset;
		refresh.disabled = !!loading;
		copy.disabled = !shown;
		state.textContent = (paused ? '已暂停自动刷新。' : '') + (issue || '显示 ' + lines.length + ' 行');
	}

	function load() {
		if (loading) {
			const requested = generation;
			return loading.then(() => requested === generation && !paused ? load() : null);
		}
		const requested = generation;
		loading = logsRPC().then(value => {
			if (requested === generation) {
				raw = value;
				loadedOnce = true;
				issue = '';
			}
		}, () => {
			if (requested === generation)
				issue = '读取日志失败。';
		}).finally(() => {
			loading = null;
			paint();
		});
		refresh.disabled = true;
		return loading;
	}

	service.addEventListener('change', paint);
	keyword.addEventListener('input', paint);
	autoscroll.addEventListener('change', paint);
	paint();

	return {
		node,
		load,
		isVisible: () => node.isConnected && node.offsetParent !== null,
		isPaused: () => paused,
		isLoading: () => !!loading,
		hasLoaded: () => loadedOnce
	};
}

function absolutePath(_, value) {
	return !value || (value.startsWith('/') && !/[\x00-\x1f\x7f]/.test(value)) ||
		'请输入有效的绝对路径，例如 /mnt/sda1/downloads。';
}

function addSettings(section, logsViewer) {
	section.tab('basic', '基本设置');
	section.tab('logs', '运行日志');

	const directories = [];
	function directory(key, label, description, placeholder) {
		const option = section.taboption('basic', form.Value, key, label, description);
		option.placeholder = placeholder;
		option.validate = absolutePath;
		directories.push(option);
		return option;
	}

	directory('xdl_dir', 'xdlwui 源码目录', '留空时检测常用目录。', '/opt/xdlwui');
	directory('snare_dir', 'Snare 源码目录', '留空时使用插件安装的版本。', '/opt/gallery-dl-openwrt/snare');
	directory('python_env', 'Python 虚拟环境目录', '可指定独立安装使用的虚拟环境。', '/opt/gallery-dl/venv');

	for (const [id, name, user, prefix] of [
		['xdlwui', 'xdlwui', 'gdl-xdl', 'xdl'], ['snare', 'Snare', 'gdl-snare', 'snare']
	]) {
		const key = prefix + '_download_dir';
		const mountKey = prefix + '_download_mount';
		const fallback = id === 'xdlwui' ? 'xdlwui 的默认目录' : 'Snare 自身设置';
		const option = directory(key, name + ' 下载目录',
			'磁盘已挂载时，保存会按需为 ' + user + ' 授权。留空时使用' + fallback + '。',
			'/mnt/sda1/' + id + '-downloads');
		option.write = function(sectionId, value) {
			return grantDirectoryRPC(id, value).then(result => {
				if (!result.valid)
					throw new Error(result.error || '无法验证下载目录。');
				uci.set('gallery-dl', sectionId, key, value);
				uci.set('gallery-dl', sectionId, mountKey, result.mount);
			});
		};
		option.remove = function(sectionId) {
			uci.unset('gallery-dl', sectionId, key);
			uci.unset('gallery-dl', sectionId, mountKey);
		};
	}

	function port(key, label, fallback) {
		const option = section.taboption('basic', form.Value, key, label);
		option.default = fallback;
		option.datatype = 'range(1024,65535)';
		option.rmempty = false;
		return option;
	}

	const xdl = port('xdl_port', 'xdlwui 网页端口', '5000');
	const snare = port('snare_port', 'Snare 网页端口', uci.get('gallery-dl', 'main', 'server_port') || '9080');
	xdl.validate = (sid, value) => Number(value) !== Number(snare.formvalue(sid)) || '两个服务的端口必须不同。';
	snare.validate = (sid, value) => Number(value) !== Number(xdl.formvalue(sid)) || '两个服务的端口必须不同。';

	const logsOption = section.taboption('logs', form.DummyValue, '_logs');
	logsOption.isChanged = () => false;
	logsOption.parse = () => Promise.resolve();
	logsOption.render = function(_, sectionId) {
		return E('div', {
			class: 'cbi-value gd-logs-field',
			id: 'cbi-gallery-dl-' + sectionId + '-_logs',
			'data-field': this.cbid(sectionId)
		}, [logsViewer.node]);
	};

	return { ports: [xdl, snare], directories };
}

return view.extend({
	load() {
		return Promise.all([
			uci.load('gallery-dl'),
			statusRPC().catch(() => null),
			...['install', 'install_yt_dlp', 'webui_action'].map(method =>
				access('ubus', 'gallery-dl', method).catch(() => false))
		]);
	},

	render([, initial, canInstall, canInstallYt, canManage]) {
		const logsViewer = createLogViewer();
		const map = new form.Map('gallery-dl');
		const section = map.section(form.NamedSection, 'main', 'settings');
		const { ports, directories } = addSettings(section, logsViewer);

		return map.render().then(settings => {
			let status = initial;
			let pending = null;
			let refreshing = null;
			let baseTried = false;
			let ytTried = '';

			const notice = E('p', { class: 'gd-notice', role: 'status' });
			const feedback = E('p', { class: 'gd-notice', role: 'status', hidden: true });
			const environment = E('code');
			const python = E('span');
			const gallery = E('span', { class: 'gd-badge' });
			const yt = E('span', { class: 'gd-badge' });
			const quickjs = E('span', { class: 'gd-badge', title: '状态接口没有单独报告 QuickJS。' }, '状态未上报');
			const installBtn = button('安装依赖', () => installDependencies());
			const reload = button('重新检测', () => refresh(false));
			const cards = [
				serviceCard('xdlwui', 'xdlwui', 'X 帖子、账号媒体和收藏下载', manage),
				serviceCard('snare', 'Snare', '其他受支持平台下载与任务历史管理', manage)
			];
			const introSection = E('section', { class: 'cbi-section gd-intro' }, [
				E('h2', {}, 'gallery-dl'),
				E('p', {}, '集成 xdlwui 与 Snare 的媒体下载管理插件，支持 X 帖子/收藏归档以及多平台视频与图集下载。'),
				E('p', {}, '两个 Web 服务仅监听路由器 LAN IPv4 地址，无独立登录保护，请在可信局域网内使用。')
			]);
			const statusSection = E('section', { class: 'cbi-section' }, [
				E('div', { class: 'gd-toolbar' }, [
					E('h3', {}, '运行状态'),
					E('div', { class: 'gd-toolbar-actions' }, [installBtn, reload])
				]),
				notice, feedback,
				E('div', { class: 'gd-env-strip' }, [
					E('span', { class: 'gd-env-item' }, [E('span', { class: 'gd-env-label' }, 'Python'), python]),
					E('span', { class: 'gd-env-item' }, [E('span', { class: 'gd-env-label' }, '虚拟环境'), environment]),
					E('span', { class: 'gd-env-item' }, [E('span', { class: 'gd-env-label' }, 'gallery-dl'), gallery]),
					E('span', { class: 'gd-env-item' }, [E('span', { class: 'gd-env-label' }, 'yt-dlp'), yt]),
					E('span', { class: 'gd-env-item' }, [E('span', { class: 'gd-env-label' }, 'QuickJS'), quickjs])
				]),
				E('div', { class: 'gd-grid' }, cards.map(card => card.node))
			]);
			const root = E('div', { class: 'gd-manager' }, [
				E('style', {}, styles),
				introSection,
				statusSection,
				settings
			]);

			function message(text) {
				feedback.textContent = text;
				feedback.hidden = !text;
			}

			function jobsBusy() {
				return status && (status.installation?.state === 'running' || status.yt_dlp?.state === 'running');
			}

			function paint() {
				const job = status?.installation || {};
				const downloader = status?.yt_dlp || {};
				const busy = !!pending || jobsBusy();
				python.textContent = status?.python || '—';
				environment.textContent = downloader.environment || '—';
				badge(gallery, status?.gallery_dl || (status ? '未检测到' : '未知'), status?.gallery_dl ? 'ok' : 'warn');
				badge(yt, downloader.state === 'running' ? '安装中' : downloader.installed ?
					(downloader.version || '已安装') : downloader.state === 'failed' ?
					'安装失败' : status ? '未检测到' : '未知',
					downloader.state === 'failed' ? 'error' : downloader.installed ? 'ok' : 'warn');
				notice.textContent = !status ? '无法读取服务状态。' :
					job.state === 'running' ? '正在处理：' + (stages[job.stage] || '安装组件') :
					job.state === 'failed' ? '安装失败：' + (stages[job.stage] || '检查组件') + '。详情见运行日志。' : '';
				notice.hidden = !notice.textContent;
				reload.disabled = !!refreshing || !!busy;
				const needsBase = !!(status?.needs_install && canInstall);
				const ytJob = status?.yt_dlp;
				const needsYt = !!(status && !status.needs_install && canInstallYt &&
					ytJob?.installable && !ytJob.installed && ytJob.environment);
				const installing = pending?.kind === 'base' || pending?.kind === 'yt' || jobsBusy();
				installBtn.hidden = !canInstall && !canInstallYt;
				installBtn.disabled = !!refreshing || !!busy || (!needsBase && !needsYt);
				installBtn.textContent = installing ? '安装中…' : '安装依赖';
				installBtn.setAttribute('aria-busy', String(installing));
				installBtn.title = !status ? '正在读取状态' : (!needsBase && !needsYt) ? '暂无需要安装的依赖' : '';
				['xdlwui', 'snare'].forEach((id, index) =>
					cards[index].update(status?.[id], canManage, busy, pending?.id === id ? pending.action : null));
			}

			function submit(label, call, work) {
				pending = work;
				message('正在提交' + label + '请求…');
				paint();
				return call().then(result => {
					if (result === true || result?.accepted === true) {
						work.deadline = Date.now() + 12000;
						message('已提交' + label + '请求。');
					} else {
						pending = null;
						message(result?.error || '请求未受理，请查看状态或运行日志。');
					}
				}, () => {
					pending = null;
					message('请求失败，请查看运行日志。');
				}).finally(paint);
			}

			function settle() {
				if (!pending?.deadline || !status)
					return;
				const work = pending;
				const state = work.kind === 'yt' ? status.yt_dlp?.state : status.installation?.state;
				const runtime = work.action === 'start' || work.action === 'stop';
				if (runtime && status[work.id]?.running === (work.action === 'start')) {
					pending = null;
				} else if (!runtime && state === 'running') {
					work.seen = true;
				} else if ((!runtime && work.seen) || Date.now() >= work.deadline) {
					pending = null;
					if (runtime)
						message('已提交请求，尚未观察到服务状态变化。');
				}
			}

			function installDependencies() {
				if (!status || pending || jobsBusy())
					return;
				if (status.needs_install) {
					if (canInstall) {
						baseTried = true;
						return submit('组件安装', installRPC, { kind: 'base' }).then(() => refresh(false));
					}
					return;
				}
				const job = status.yt_dlp;
				if (canInstallYt && job?.installable && !job.installed && job.environment) {
					ytTried = job.environment;
					return submit('yt-dlp 安装', () => ytRPC(job.environment), { kind: 'yt' })
						.then(() => refresh(false));
				}
			}

			function installMissing(retry) {
				if (!status || pending || jobsBusy())
					return;
				if (status.needs_install) {
					if (canInstall && (!baseTried || retry) && (status.installation?.state !== 'failed' || retry)) {
						baseTried = true;
						return submit('组件安装', installRPC, { kind: 'base' });
					}
					return;
				}
				const job = status.yt_dlp;
				if (canInstallYt && job?.installable && !job.installed && job.environment &&
				    (retry || (ytTried !== job.environment && job.state !== 'failed'))) {
					ytTried = job.environment;
					return submit('yt-dlp 安装', () => ytRPC(job.environment), { kind: 'yt' });
				}
			}

			function refresh(retry) {
				if (refreshing)
					return refreshing;
				refreshing = statusRPC().then(result => {
					status = result;
					settle();
					return installMissing(retry);
				}, () => { status = null; }).finally(() => {
					refreshing = null;
					paint();
				});
				if (retry)
					reload.disabled = true;
				return refreshing;
			}

			function manage(id, action) {
				if (!canManage || pending || jobsBusy())
					return;
				submit(actions[action], () => actionRPC(id, action), { kind: 'service', id, action })
					.then(() => refresh(false));
			}

			let recordedPorts = ports.map(option => option.formvalue('main')).join('/');
			settings.addEventListener('input', () => {
				directories.forEach(option => option.triggerValidation('main'));
				const current = ports.map(option => option.formvalue('main')).join('/');
				if (recordedPorts !== current) {
					recordedPorts = current;
					ports.forEach(option => option.triggerValidation('main'));
				}
			});

			function syncVisibleLogs() {
				setTimeout(() => {
					if (logsViewer.isVisible() && (!logsViewer.isPaused() || !logsViewer.hasLoaded()))
						logsViewer.load();
				}, 0);
			}

			const logsPane = logsViewer.node.closest('[data-tab]');
			if (logsPane)
				logsPane.addEventListener('cbi-tab-active', syncVisibleLogs);
			settings.addEventListener('cbi-tab-active', syncVisibleLogs);
			settings.addEventListener('click', event => {
				if (event.target.closest('.cbi-tabmenu'))
					syncVisibleLogs();
			});

			paint();
			let mounted = false;
			poll.add(function pollStatus() {
				if (!root.isConnected) {
					if (mounted)
						poll.remove(pollStatus);
					return;
				}
				mounted = true;
				const tasks = [refresh(false)];
				if (logsViewer.isVisible() && !logsViewer.isPaused() && !logsViewer.isLoading())
					tasks.push(logsViewer.load());
				return Promise.all(tasks);
			}, 5);
			installMissing(false);
			return root;
		});
	}
});
