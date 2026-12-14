"""Interactive setup on the server. No secret may be supplied in command-line arguments."""
import argparse
import fcntl
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import warnings

HERE = Path(__file__).resolve().parent


def hidden(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        return getpass.getpass(prompt)


def replace_file(path, data):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False, encoding='utf8') as out:
        temp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def configure_wechat(env, appid, run):
    original = env.read_text(encoding='utf8')
    keys = ['WECHAT_MINIPROGRAM_APPID', 'WECHAT_MINIPROGRAM_SECRET']
    for key in keys:
        if re.findall('^' + key + '=(.*)$', original, re.MULTILINE) != ['']:
            raise SystemExit('已有微信配置或格式异常，已停止，不覆盖原值。')
    print('请与微信公众平台核对本项目的 AppID', appid)
    if input('确认一致并重建 API 容器时请输入 YES > ').strip() != 'YES':
        raise SystemExit('已取消。')
    secret = hidden('请输入 AppSecret（不回显）> ').strip()
    if not re.fullmatch('[a-zA-Z0-9_-]{16,128}', secret):
        raise SystemExit('输入格式有误，未保存。')
    content = original
    for key, value in zip(keys, [appid, secret]):
        content = re.sub('^' + key + '=$', key + '=' + value, content, flags=re.MULTILINE)
    if env.read_text(encoding='utf8') != original:
        raise SystemExit('配置已被其他进程修改，请重新核对。')
    update = ['up', '-d', '--no-deps', '--no-build', '--wait', '--wait-timeout', '100', 'api']
    replace_file(env, content)
    try:
        run(update)
        run(['exec', '-T', 'api', 'node', 'scripts/checkMiniRelease.js', '--server'])
    except (Exception, KeyboardInterrupt):
        replace_file(env, original)
        run(update)
        raise SystemExit('自检未完成，已恢复原配置。')
    print('已配置登录参数。请在微信真机上验证授权及登录。')


def create_owner(run):
    print('仅首次启用，创建一个拥有全部后台权限的负责人。已存在后台人员时会拒绝执行。')
    if input('由负责人本人设置时请输入 YES > ').strip() != 'YES':
        raise SystemExit('已取消。')
    phone = hidden('管理端登录手机号（不回显）> ').strip()
    password = hidden('密码至少 12 位，含字母和数字，不能含手机号，最多 72 字节（不回显）> ')
    if password != hidden('请再次输入密码（不回显）> '):
        raise SystemExit('密码不一致，已取消。')
    source = (HERE / 'first-owner.js').read_text(encoding='utf8')
    run(['exec', '-T', 'api', 'node', '-e', source], input=json.dumps({'phone': phone, 'password': password}))


def main():
    parser = argparse.ArgumentParser(description='私有服务器首次配置')
    parser.add_argument('task', choices=['wechat', 'owner'])
    args = parser.parse_args()
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SystemExit('只允许在交互式终端运行。')
    os.umask(0o077)
    env = Path(os.environ.get('ENV_FILE', HERE.parent.parent / 'runtime.env')).absolute()
    if env.is_symlink() or not env.is_file() or env.stat().st_mode & 0o077 or env.stat().st_uid != os.getuid():
        raise SystemExit('请核对环境文件路径、权限及所有人。')
    base = ['sudo', '-n', 'docker', 'compose', '--env-file', str(env), '-f', str(HERE / 'compose.yaml')]

    def run(command, **kwargs):
        return subprocess.run(base + command, check=True, text=True, **kwargs)

    with (env.parent / '.ygby-setup.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(['config', '--quiet'])
        if args.task == 'owner':
            create_owner(run)
        else:
            project = json.loads((HERE.parent / 'frontend/project.config.json').read_text(encoding='utf8'))
            appid = project['appid']
            if not re.fullmatch('wx[0-9a-fA-F]{16}', appid):
                raise SystemExit('请先核对项目中的 AppID。')
            configure_wechat(env, appid, run)


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, EOFError, getpass.GetPassWarning):
        sys.exit('交互输入已终止。')
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError):
        sys.exit('未能完成操作，请检查当前发布目录、配置和服务状态。')
