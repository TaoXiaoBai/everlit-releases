"""按锁定版燃气发电机的满罐燃烧上限核对新世界配置。"""
from decimal import Decimal
import re
import tomllib

# 每台独立机组按四安培，GT 每 EU 对应 4 FE。蒸汽阶段不要求主线发电。
LIMITS = {2: 512, 3: 2048, 4: 32768, 5: 131072, 6: 2097152, 7: 8388608}


def full_gas_rates(generators, conversion):
    gas = generators["gas_generator"]
    ticks = int(gas["ethyleneBurnTicks"])
    bio = Decimal(generators["bio_generator"]["bioGeneration"])
    density = Decimal(gas["ethyleneDensityMultiplier"])
    hydrogen = Decimal(conversion["HydrogenEnergyDensity"])
    joules_per_fe = Decimal(conversion["feConversionRate"])
    if min(ticks, bio, density, hydrogen, joules_per_fe) <= 0:
        raise ValueError("无效的燃气或能量换算系数")
    # TileEntityGasGenerator 按储量比例每刻最多消耗 256 个燃烧刻。
    return (256 * hydrogen / joules_per_fe,
            256 * (hydrogen + 2 * bio * density) / ticks / joules_per_fe)


def verify(server):
    try:
        config = server / "config"
        world = server / "world/serverconfig"
        ie = tomllib.loads((world / "immersiveengineering-server.toml").read_text())
        generators = tomllib.loads((config / "Mekanism/generators.toml").read_text())["generators"]
        conversion = tomllib.loads((config / "Mekanism/general.toml").read_text())["general"]["energy_conversion"]
        gt = (config / "gtceu.yaml").read_text()
        diesel = ie["machines"]["dieselGen_output"]
        h, e = full_gas_rates(generators, conversion)
        if any(not re.search(rf"^\s*{key}:\s*4\s*$", gt, re.M) for key in ("euToFeRatio", "feToEuRatio")):
            return False, "请复核 GT 与 FE 的换算"
        ok = (0 < diesel <= LIMITS[2] and max(h, e) <= LIMITS[4] and
              generators["gas_generator"]["ethyleneBurnTicks"] == 90 and
              Decimal(conversion["feConversionRate"]) == Decimal("2.5"))
        return ok, f"柴油 {diesel}，满罐氢 {h:.0f}，乙烯理论上界 {e:.2f} FE/t"
    except (KeyError, ValueError, ArithmeticError, TypeError, OSError) as error:
        return False, f"无法复核发电配置 {error}"
