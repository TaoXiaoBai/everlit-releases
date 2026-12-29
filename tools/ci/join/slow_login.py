"""登录到一半不再说话的连接，服务器多久才断。用来核对 Packet Fixer 把登录等待从 30 秒放宽到 120 秒。

只连本机。走到 Forge 的登录协商就停住，之后只收不发，记下服务器主动断开用了多少秒。
"""
import socket
import struct
import sys
import time


def varint(n):
    out = b""
    while True:
        n, low = n >> 7, n & 0x7F
        out += bytes([low | (0x80 if n else 0)])
        if not n:
            return out


def text(s):
    raw = s.encode()
    return varint(len(raw)) + raw


def packet(number, body):
    raw = varint(number) + body
    return varint(len(raw)) + raw


def main(port=25565, limit=200):
    started = time.monotonic()
    got = 0
    with socket.create_connection(("127.0.0.1", port), timeout=20) as link:
        # 763 是 1.20.1 的协议号。地址后面的 FML3 是 Forge 客户端的记号，没有它服务器当场就断。
        link.sendall(packet(0, varint(763) + text("127.0.0.1\0FML3\0") + struct.pack(">H", port) + varint(2)))
        link.sendall(packet(0, text("SlowProbe") + b"\0"))
        link.settimeout(limit)
        try:
            while chunk := link.recv(65536):
                got += len(chunk)
        except TimeoutError:
            print(f"seconds=-1 bytes={got}")
            return
        except ConnectionError:
            pass
    print(f"seconds={time.monotonic() - started:.1f} bytes={got}")


if __name__ == "__main__":
    main(*map(int, sys.argv[1:]))
