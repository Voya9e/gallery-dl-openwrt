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

function webUrl(port, path) {
	var url = new URL(window.location.href);
	url.protocol = 'http:';
	url.port = port;
	url.pathname = path;
	url.search = '';
	url.hash = '';
	return url.href;
}

function serviceRow(name, description, state, port, path) {
	state = state || {};
	return E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td' }, [E('strong', {}, name), E('div', {}, description)]),
		E('td', { 'class': 'td' }, state.installed ? '已检测到' : '未检测到'),
		E('td', { 'class': 'td' }, [
			E('div', {}, state.path || '—'),
			state.version ? E('small', {}, '版本 ' + state.version) : ''
		]),
		E('td', { 'class': 'td' }, [
			E('a', {
				'class': 'btn cbi-button cbi-button-action',
				'href': webUrl(port, path),
				'target': '_blank',
				'rel': 'noopener noreferrer'
			}, '打开 Web UI')
		])
	]);
}

function validDirectory(section, value) {
	return !value || value.charAt(0) === '/' || '请输入绝对路径';
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('gallery-dl'),
			callStatus().catch(function() { return null; })
		]);
	},

	render: function(data) {
		var status = data[1];
		var settings = uci.get('gallery-dl', 'main') || {};
		var map = new form.Map('gallery-dl', 'gallery-dl',
			'检查现有下载前端。保存路径和端口后，刷新页面重新检测。');
		var section = map.section(form.NamedSection, 'main', 'settings', '检测设置');
		var option = section.option(form.Value, 'xdl_dir', 'xdlwui 源码目录',
			'包含 app.py、templates 和 static 的绝对路径。留空时检查常用目录。');
		option.placeholder = '/opt/xdlwui';
		option.validate = validDirectory;

		option = section.option(form.Value, 'server_path', 'gallery-dl-server 安装路径',
			'可填写可执行文件、Python 模块目录或源码根目录。留空时检查常用路径。');
		option.placeholder = '/opt/gallery-dl-server';
		option.validate = validDirectory;

		option = section.option(form.Value, 'python_env', 'Python 虚拟环境目录',
			'两个应用使用虚拟环境时填写，例如 /opt/gallery-dl/venv。');
		option.placeholder = '/opt/gallery-dl/venv';
		option.validate = validDirectory;

		option = section.option(form.Value, 'xdl_port', 'xdlwui 网页端口');
		option.datatype = 'port';
		option.default = '5000';
		option.rmempty = false;

		option = section.option(form.Value, 'server_port', 'gallery-dl-server 网页端口');
		option.datatype = 'port';
		option.default = '9080';
		option.rmempty = false;

		return map.render().then(function(node) {
			var panel = E('section', { 'class': 'cbi-section' }, [
				E('h3', {}, '安装检测'),
				E('button', {
					'type': 'button',
					'class': 'btn cbi-button',
					'click': ui.createHandlerFn(window, function() { window.location.reload(); })
				}, '重新检测')
			]);
			if (status) {
				panel.appendChild(E('p', {},
					'Python：' + (status.python || '未检测到') +
					'　gallery-dl：' + (status.gallery_dl || '版本未知')));
				panel.appendChild(E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr table-titles' }, [
						E('th', { 'class': 'th' }, '应用'),
						E('th', { 'class': 'th' }, '安装文件'),
						E('th', { 'class': 'th' }, '检测路径'),
						E('th', { 'class': 'th' }, '网页入口')
					]),
					serviceRow('xdlwui', 'X 帖子、账号媒体与收藏',
						status.xdlwui, settings.xdl_port || '5000', '/'),
					serviceRow('gallery-dl-server', '其他受支持的平台',
						status.server, settings.server_port || '9080', '/gallery-dl')
				]));
				panel.appendChild(E('p', {}, '端口仅用于生成网页入口。安装检测按文件判断。'));
			} else {
				panel.appendChild(E('p', {}, '无法读取安装状态。请检查 rpcd 并重新检测。'));
			}
			node.insertBefore(panel, node.firstChild);
			return node;
		});
	}
});
