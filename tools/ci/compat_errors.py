"""只检查已经修正的具体资源。保留完整日志和原有的全局审计。"""

RESOURCES = (
    "megacells:blocks/mega_emc_interface",
    "ctov:wares/cardboard_box",
    "ctov:wares/sealed_delivery_agreement",
    "lightmanscurrency:chest/village/idas_taiga_large_bank",
    "sob:get_prickly_pear",
    "industrialforegoing:recipes/misc/simulated_hydroponic_bed",
    "minecolonies:block/cartographer_hutblock",
    "mowziesmobs:models/block/black_pink_grottol.json",
    "mowziesmobs:models/block/diamond_grottol.json",
)


def failures(lines):
    return sorted({key for line in lines if "/ERROR]" in line or "/FATAL]" in line
                   for key in RESOURCES if key in line})
