"""登录到一半停住的连接，服务器多久才断。只连本机，走到 Forge 的登录协商就停。

silent  之后一个字节也不发。连接层三十秒没收到数据就断。
drip    报一个很长的包，然后每五秒发一个字节，永远发不完。连接层一直有数据，只剩登录总时长在管。
        原版 600 刻（30 秒），Packet Fixer 的 timeout=120 把它变成 2,400 刻（120 秒）。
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


def main(mode, port=25565, limit=220):
    # 专服说“好了”以后，还要过几秒 Forge 才放人进来，太早连会当场被请出去
    for _ in range(20):
        took, got = attempt(mode, port, limit)
        if took < 0 or took >= 5:
            break
        time.sleep(5)
    print(f"seconds={took:.1f} bytes={got}")


def attempt(mode, port, limit):
    started = time.monotonic()
    got = 0
    with socket.create_connection(("127.0.0.1", port), timeout=20) as link:
        # 763 是 1.20.1 的协议号。地址后面的 FML3 是 Forge 客户端的记号，没有它服务器当场就断。
        link.sendall(packet(0, varint(763) + text("127.0.0.1\0FML3\0") + struct.pack(">H", port) + varint(2)))
        link.sendall(packet(0, text("Slow" + mode.capitalize()) + b"\0"))
        if mode == "drip":
            link.sendall(varint(10000))
        sent = time.monotonic()
        link.settimeout(1)
        while time.monotonic() - started < limit:
            try:
                chunk = link.recv(65536)
                if not chunk:
                    break
                got += len(chunk)
            except TimeoutError:
                pass
            except ConnectionError:
                break
            if mode == "drip" and time.monotonic() - sent >= 5:
                sent = time.monotonic()
                try:
                    link.sendall(b"\0")
                except OSError:
                    break
        else:
            return -1, got
    return time.monotonic() - started, got


if __name__ == "__main__":
    main(sys.argv[1], *map(int, sys.argv[2:]))
