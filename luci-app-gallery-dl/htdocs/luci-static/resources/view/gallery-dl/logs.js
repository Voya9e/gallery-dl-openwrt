'use strict';
'require view';
'require rpc';

var callLogs = rpc.declare({
	object: 'gallery-dl',
	method: 'logs',
	expect: { log: '' },
	reject: true
});

return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	render: function() {
		var output = E('pre', {
			'aria-live': 'polite',
			'style': 'max-height:65vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;'
		});
		var refresh = E('button', { 'class': 'btn cbi-button cbi-button-action' }, '刷新日志');

		function loadLogs() {
			refresh.disabled = true;
			callLogs().then(function(log) {
				output.textContent = log || '暂无安装或服务日志。';
			}, function() {
				output.textContent = '读取日志失败，请重试。';
			}).finally(function() {
				refresh.disabled = false;
			});
		}

		refresh.addEventListener('click', loadLogs);
		loadLogs();
		return E('div', { 'class': 'cbi-section' }, [
			E('h2', {}, 'gallery-dl 运行日志'),
			refresh,
			output
		]);
	}
});
