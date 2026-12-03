'use strict';
'require view';
'require rpc';
'require poll';

const readLogs = rpc.declare({
	object: 'gallery-dl', method: 'logs', expect: { log: '' }, reject: true
});

const styles = `
.gd-log-tools { display:flex; flex-wrap:wrap; align-items:center; gap:.65rem; margin:.75rem 0; }
.gd-log-tools label { display:inline-flex; flex-wrap:wrap; align-items:center; gap:.35rem; }
.gd-log-tools input[type="search"] { max-width:100%; }
.gd-log-output { box-sizing:border-box; min-height:16rem; max-height:65vh; overflow:auto;
	white-space:pre-wrap; overflow-wrap:anywhere; margin-top:.65rem; padding:.85rem;
	border:1px solid var(--border-color-medium,rgba(128,128,128,.38)); border-radius:.65rem; }
`;

function button(text, handler) {
	const node = E('button', { type: 'button', class: 'btn cbi-button cbi-button-action' }, text);
	node.addEventListener('click', handler);
	return node;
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

return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	render() {
		let raw = '';
		let shown = '';
		let paused = false;
		let loading = null;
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
		const root = E('section', { class: 'cbi-section' }, [
			E('style', {}, styles),
			E('h2', {}, 'gallery-dl 运行日志'),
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
			loading = readLogs().then(value => {
				if (requested === generation) {
					raw = value;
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
		load();
		let mounted = false;
		poll.add(function pollLogs() {
			if (!root.isConnected) {
				if (mounted)
					poll.remove(pollLogs);
				return;
			}
			mounted = true;
			if (!paused && !loading)
				return load();
		}, 5);
		return root;
	}
});
