#!/usr/bin/env python3
"""
初始化管理员账号脚本。
支持通过命令行参数、环境变量或交互式输入自定义用户名；
未指定密码时自动生成高强度随机密码并打印（仅展示一次）。
"""
import argparse
import asyncio
import os
import secrets
import string
import sys


def generate_strong_password(length: int = 20) -> str:
    """
    生成高强度随机密码（确保同时包含大小写字母、数字和符号，排除易混淆字符）。

    参数:
        length: 密码长度，默认 20 位
    返回:
        随机密码字符串
    """
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    lower = "abcdefghijkmnopqrstuvwxyz"
    digits = "23456789"
    symbols = "!@#$%^&*-_=+"
    all_chars = upper + lower + digits + symbols

    required = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(symbols),
    ]
    rest = [secrets.choice(all_chars) for _ in range(max(length - len(required), 8))]
    chars = required + rest
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def parse_args() -> argparse.Namespace:
    """解析命令行参数。"""
    parser = argparse.ArgumentParser(
        description="创建 PhishGuard 管理员账号（支持自定义用户名与自动生成随机密码）"
    )
    parser.add_argument(
        "-u", "--username",
        default=None,
        help="管理员用户名（也可通过环境变量 ADMIN_USER 指定；交互终端中留空将提示输入）",
    )
    parser.add_argument(
        "-p", "--password",
        default=None,
        help="管理员密码（也可通过环境变量 ADMIN_PASSWORD 指定；留空则自动生成高强度随机密码）",
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="若该管理员已存在，则重置其密码",
    )
    return parser.parse_args()


def resolve_username(cli_username: str | None) -> str:
    """确定管理员用户名：CLI 参数 > 环境变量 > 交互输入 > 默认 admin。"""
    if cli_username and cli_username.strip():
        return cli_username.strip()

    env_user = os.environ.get("ADMIN_USER", "").strip()
    if env_user:
        return env_user

    if sys.stdin.isatty():
        entered = input("请输入管理员用户名 [admin]: ").strip()
        return entered or "admin"

    return "admin"


async def main() -> None:
    """执行管理员创建或密码重置逻辑。"""
    args = parse_args()
    username = resolve_username(args.username)

    raw_password = args.password or os.environ.get("ADMIN_PASSWORD", "").strip()
    auto_generated = False
    if not raw_password:
        raw_password = generate_strong_password(20)
        auto_generated = True

    from sqlalchemy import select
    from app.database import engine, Base, AsyncSessionLocal
    from app.models.user import User, UserRole
    from app.services.auth import get_password_hash

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as session:
        existing = (
            await session.execute(select(User).where(User.username == username))
        ).scalar_one_or_none()

        if existing:
            if not args.reset:
                print(f"管理员账号 '{username}' 已存在。如需重置密码请添加 --reset 参数。")
                return
            existing.hashed_password = get_password_hash(raw_password)
            existing.role = UserRole.admin
            await session.commit()
            action = "密码已重置"
        else:
            user = User(
                username=username,
                hashed_password=get_password_hash(raw_password),
                role=UserRole.admin,
            )
            session.add(user)
            await session.commit()
            action = "创建成功"

    print("=" * 56)
    print(f" PhishGuard 管理员账号{action}")
    print("-" * 56)
    print(f" 用户名 (Username): {username}")
    print(f" 密  码 (Password): {raw_password}")
    if auto_generated:
        print(" 提示：该密码为随机生成且仅展示一次，请立即妥善保存！")
    print("=" * 56)


if __name__ == "__main__":
    asyncio.run(main())
