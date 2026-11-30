#pragma once
// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — Game Data & Definitions
// Civilizations, Ages, Politicians, Units, Buildings, Home City Deck, Upgrades
// ============================================================================
#include <string>
#include <vector>
#include "math3d.hpp"

namespace aoe {

constexpr int MAP_W = 84;
constexpr int MAP_H = 84;
constexpr int POP_HARD_CAP = 100;

enum class TerrainType : uint8_t {
    Grass = 0, Meadow, Dirt, Road, Sand, Water, Ford, Hill
};

enum class CivId : int { British = 0, French = 1, Spanish = 2 };
enum class Difficulty : int { Easy = 0, Medium = 1, Hard = 2 };

enum class UnitType : int {
    Settler = 0,
    Explorer,
    Pikeman,
    Musketeer,
    Skirmisher,
    Hussar,
    Falconet,
    Minuteman,
    GuardianWolf,
    GuardianOutlaw,
    Count
};

enum class BuildingType : int {
    TownCenter = 0,
    House,
    Mill,
    Market,
    Barracks,
    Stable,
    Foundry,
    Outpost,
    Fort,
    TradingPost,
    Count
};

enum class ResourceKind : int {
    Tree = 0, Mine, Bison, Berries, Crate
};

enum class ResType : int { Food = 0, Wood = 1, Coin = 2, XP = 3 };

struct Cost {
    float food = 0, wood = 0, coin = 0;
};

struct CivDef {
    CivId id;
    const char* name;
    const char* shortName;
    const char* leader;
    const char* homeCity;
    const char* desc;
    Vec3 color;
    Vec3 accent;
    bool manorSettler;
    float houseWoodCost;
    float gatherMult;
    float xpMult;
    float muskMult;
    float hussarMult;
    float pikeMult;
    float expMult;
    float startFood, startWood, startCoin;
};

struct UnitDef {
    UnitType type;
    const char* name;
    const char* shortTag;
    const char* role;
    const char* hotkey;
    int ageReq;
    Cost cost;
    int pop;
    float trainTime;
    float hp;
    float speed;
    float radius;
    float sight;
    float attack;
    float meleeAttack;
    float range;
    float minRange;
    float meleeSwitchDist;
    float attackCd;
    float splashRadius;
    float hpDrain;
    bool meleeOnly;
    bool gunpowder;
    bool cannon;
    bool isHero;
    bool isHeavyInf;
    bool isLightInf;
    bool isCavalry;
    bool isArtillery;
    float bonusVsCav;
    float bonusVsHeavyInf;
    float bonusVsLightInf;
    float bonusVsArtillery;
    float bonusVsBuilding;
    float bonusVsInf;
    float xpKill;
    float xpTrain;
};

struct BuildingDef {
    BuildingType type;
    const char* name;
    const char* britishName;
    const char* desc;
    const char* hotkey;
    int ageReq;
    Cost cost;
    float size;
    float hp;
    float sight;
    float buildTime;
    int popProvide;
    float attack;
    float range;
    float attackCd;
    float splashRadius;
    bool cannon;
    bool isMill;
    bool isMarket;
    bool isTradingPost;
    bool cardOnly;
    float xpBuild;
    float xpKill;
};

struct PoliticianDef {
    int id;
    int targetAge;
    const char* name;
    const char* desc;
    float timeMult;
    float crateWood;
    float crateCoin;
    bool freeOutpost;
    UnitType spawnUnit;
    int spawnCount;
};

struct HomeCityCard {
    int id;
    int ageReq;
    const char* name;
    const char* category;
    const char* badge;
    const char* desc;
    UnitType unitType;
    int unitCount;
    ResType crateRes;
    float crateAmount;
    float woodTrickle;
    float gatherBoost;
    bool spawnFort;
};

struct UpgradeDef {
    int id;
    const char* name;
    const char* desc;
    int ageReq;
    Cost cost;
    float time;
    BuildingType building;
};

inline const CivDef CIV_DEFS[3] = {
    {
        CivId::British, "Британская империя", "Британия", "Королева Елизавета", "Лондон",
        "Усадьбы бесплатно создают 1 Поселенца. Усиленные мушкетёры (+12%).",
        {0.76f, 0.14f, 0.16f}, {0.95f, 0.78f, 0.34f},
        true, 135.0f, 1.0f, 1.0f, 1.12f, 1.0f, 1.0f, 1.0f,
        220, 220, 110
    },
    {
        CivId::French, "Французская империя", "Франция", "Наполеон Бонапарт", "Париж",
        "Поселенцы добывают на 22% быстрее и крепче в бою. Усиленные гусары (+15%).",
        {0.14f, 0.34f, 0.74f}, {0.92f, 0.82f, 0.50f},
        false, 100.0f, 1.22f, 1.0f, 1.0f, 1.15f, 1.0f, 1.0f,
        220, 200, 120
    },
    {
        CivId::Spanish, "Испанская империя", "Испания", "Королева Изабелла", "Севилья",
        "Опыт (XP) копится на 25% быстрее. Сильный Исследователь и пикинёры.",
        {0.82f, 0.56f, 0.08f}, {0.72f, 0.14f, 0.16f},
        false, 100.0f, 1.0f, 1.25f, 1.0f, 1.0f, 1.15f, 1.25f,
        200, 200, 180
    }
};

inline const UnitDef UNIT_DEFS[static_cast<int>(UnitType::Count)] = {
    // Settler
    {UnitType::Settler, "Поселенец", "ПОС", "Экономика", "Q", 1, {100,0,0}, 1, 10.0f,
     150, 2.85f, 0.38f, 7.8f, 9, 7, 4.5f, 0, 0, 1.5f, 0, 0,
     false, true, false, false, false, false, false, false,
     1,1,1,1,1,1, 10, 10},
    // Explorer
    {UnitType::Explorer, "Исследователь", "ГЕР", "Герой-разведчик", "E", 1, {0,0,0}, 0, 0.0f,
     460, 3.45f, 0.42f, 12.0f, 22, 18, 6.2f, 0, 0, 1.55f, 0, 0,
     false, true, false, true, false, false, false, false,
     1,1,1,1,1,1, 40, 0},
    // Pikeman
    {UnitType::Pikeman, "Пикинёр", "ПИК", "Антикавалерия", "Q", 2, {40,40,0}, 1, 9.0f,
     145, 3.25f, 0.38f, 7.8f, 12, 12, 1.25f, 0, 0, 1.2f, 0, 0,
     true, false, false, false, true, false, false, false,
     2.2f, 1, 1, 1.5f, 2.6f, 1, 14, 8},
    // Musketeer
    {UnitType::Musketeer, "Мушкетёр", "МУШ", "Линейная пехота", "W", 2, {75,0,25}, 1, 11.0f,
     175, 2.90f, 0.38f, 9.0f, 25, 16, 7.2f, 0, 2.1f, 1.85f, 0, 0,
     false, true, false, false, true, false, false, false,
     2.4f, 1, 1, 1, 1.15f, 1, 18, 10},
    // Skirmisher
    {UnitType::Skirmisher, "Стрелок", "СТР", "Снайпер", "E", 3, {50,0,65}, 1, 12.0f,
     135, 3.15f, 0.37f, 10.5f, 22, 8, 9.4f, 0, 0, 1.75f, 0, 0,
     false, true, false, false, false, true, false, false,
     1, 2.1f, 1, 1, 1, 1, 22, 12},
    // Hussar
    {UnitType::Hussar, "Гусар", "ГУС", "Тяж. кавалерия", "Q", 2, {120,0,80}, 2, 14.0f,
     340, 4.55f, 0.50f, 9.5f, 30, 30, 1.4f, 0, 0, 1.25f, 0, 0,
     true, false, false, false, false, false, true, false,
     1, 1, 1.8f, 2.3f, 1, 1, 32, 18},
    // Falconet
    {UnitType::Falconet, "Фальконет", "ПУШ", "Артиллерия", "Q", 3, {0,100,320}, 4, 18.0f,
     250, 2.15f, 0.62f, 12.2f, 92, 0, 11.8f, 2.4f, 0, 3.1f, 2.35f, 0,
     false, false, true, false, false, false, false, true,
     1, 1, 1, 1, 2.4f, 2.2f, 65, 35},
    // Minuteman
    {UnitType::Minuteman, "Ополченец", "ОПЛ", "Ополчение", "M", 1, {0,0,0}, 0, 0.0f,
     155, 3.0f, 0.37f, 8.0f, 21, 12, 6.5f, 0, 0, 1.7f, 0, 2.1f,
     false, true, false, false, true, false, false, false,
     1.5f, 1, 1, 1, 1, 1, 8, 0},
    // Guardian Wolf
    {UnitType::GuardianWolf, "Свирепый волк", "ВЛК", "Страж клада", "", 1, {0,0,0}, 0, 0.0f,
     110, 3.7f, 0.38f, 5.4f, 12, 12, 1.1f, 0, 0, 1.15f, 0, 0,
     true, false, false, false, false, false, false, false,
     1,1,1,1,1,1, 24, 0},
    // Guardian Outlaw
    {UnitType::GuardianOutlaw, "Пират-страж", "ПИР", "Страж клада", "", 1, {0,0,0}, 0, 0.0f,
     165, 2.75f, 0.38f, 6.4f, 16, 10, 6.0f, 0, 0, 1.9f, 0, 0,
     false, true, false, false, false, false, false, false,
     1,1,1,1,1,1, 38, 0},
};

inline const BuildingDef BUILDING_DEFS[static_cast<int>(BuildingType::Count)] = {
    {BuildingType::TownCenter, "Ратуша", "Ратуша", "Обучает поселенцев, переводит эпохи, отстреливается", "T",
     1, {0,500,0}, 2.35f, 2600, 13.0f, 30, 10, 26, 8.8f, 1.45f, 0, false, false, false, false, false, 100, 300},
    {BuildingType::House, "Дом", "Усадьба", "+10 к населению (у Британии +1 Поселенец!)", "Q",
     1, {0,100,0}, 1.35f, 650, 6.5f, 10, 10, 0, 0, 0, 0, false, false, false, false, false, 36, 35},
    {BuildingType::Mill, "Мельница", "Мельница", "Бесконечная добыча Еды для поселенцев", "W",
     1, {0,260,0}, 1.75f, 950, 7.0f, 16, 0, 0, 0, 0, 0, false, true, false, false, false, 55, 50},
    {BuildingType::Market, "Рынок", "Рынок", "Обмен ресурсов и экономические улучшения", "E",
     1, {0,100,0}, 1.65f, 800, 6.5f, 12, 0, 0, 0, 0, 0, false, false, true, false, false, 38, 40},
    {BuildingType::Barracks, "Казарма", "Казарма", "Обучает Пикинёров, Мушкетёров и Стрелков", "A",
     2, {0,200,0}, 1.85f, 1550, 7.5f, 16, 0, 0, 0, 0, 0, false, false, false, false, false, 65, 85},
    {BuildingType::Stable, "Конюшня", "Конюшня", "Обучает тяжёлую кавалерию — Гусар", "S",
     2, {0,200,0}, 1.85f, 1500, 7.5f, 16, 0, 0, 0, 0, 0, false, false, false, false, false, 65, 85},
    {BuildingType::Foundry, "Пушечный завод", "Пушечный завод", "Отливает полевые пушки Фальконет (Эпоха III)", "D",
     3, {0,300,0}, 1.95f, 1750, 8.0f, 20, 0, 0, 0, 0, 0, false, false, false, false, false, 90, 120},
    {BuildingType::Outpost, "Аванпост", "Аванпост", "Оборонительная башня с мушкетным гарнизоном", "F",
     2, {0,200,0}, 1.25f, 1350, 11.5f, 14, 0, 30, 9.8f, 1.55f, 0, false, false, false, false, false, 55, 75},
    {BuildingType::Fort, "Звёздный форт", "Звёздный форт", "Крепость из Метрополии: пушки + найм войск", "",
     3, {0,0,0}, 2.45f, 3800, 13.0f, 1, 0, 68, 11.4f, 2.1f, 1.8f, true, false, false, false, true, 150, 260},
    {BuildingType::TradingPost, "Фактория", "Фактория", "На Торговом пути: дилижанс привозит XP или ресурсы", "R",
     1, {0,200,0}, 1.55f, 1200, 8.5f, 13, 0, 0, 0, 0, 0, false, false, false, true, false, 75, 90},
};

inline const char* AGE_ROMAN[4] = {"", "I", "II", "III"};
inline const char* AGE_NAMES[4] = {"", "Эпоха открытий", "Эпоха торговли", "Эпоха крепостей"};
inline const Cost AGE_COSTS[4] = {{0,0,0}, {0,0,0}, {800,0,0}, {1200,0,1000}};
inline const float AGE_TIMES[4] = {0, 0, 22.0f, 28.0f};

inline const PoliticianDef POLITICIANS[4] = {
    {0, 2, "Интендант", "+400 Дерева в ящиках у Ратуши", 1.0f, 400, 0, false, UnitType::Settler, 0},
    {1, 2, "Губернатор", "Бесплатный Аванпост и +200 Монет", 1.0f, 0, 200, true, UnitType::Settler, 0},
    {2, 3, "Изгнанный принц", "Переход в Эпоху III в 2 раза быстрее + 150 Монет", 0.5f, 0, 150, false, UnitType::Settler, 0},
    {3, 3, "Авантюрист", "+6 Стрелков-егерей у Ратуши", 1.0f, 0, 0, false, UnitType::Skirmisher, 6},
};

inline const HomeCityCard HC_CARDS[12] = {
    // Age I
    {0, 1, "3 Поселенца", "Экономика", "x3", "Присылает 3 новых Поселенцев к Ратуше", UnitType::Settler, 3, ResType::Food, 0, 0, 1.0f, false},
    {1, 1, "300 Дерева", "Ресурсы", "300", "Ящики с 300 Дерева у Ратуши", UnitType::Settler, 0, ResType::Wood, 300, 0, 1.0f, false},
    {2, 1, "300 Еды", "Ресурсы", "300", "Ящики с 300 Еды у Ратуши", UnitType::Settler, 0, ResType::Food, 300, 0, 1.0f, false},
    {3, 1, "Лесная хартия", "Приток", "+3.5/с", "Постоянный приток +3.5 Дерева/сек", UnitType::Settler, 0, ResType::Wood, 0, 3.5f, 1.0f, false},
    // Age II
    {4, 2, "5 Мушкетёров", "Армия", "x5", "Отряд из 5 колониальных Мушкетёров", UnitType::Musketeer, 5, ResType::Food, 0, 0, 1.0f, false},
    {5, 2, "4 Гусара", "Армия", "x4", "Эскадрон из 4 тяжёлых Гусар", UnitType::Hussar, 4, ResType::Food, 0, 0, 1.0f, false},
    {6, 2, "700 Монет", "Ресурсы", "700", "Крупная партия 700 Монет у Ратуши", UnitType::Settler, 0, ResType::Coin, 700, 0, 1.0f, false},
    {7, 2, "Торговая компания", "Улучшение", "+20%", "Все Поселенцы добывают на 20% быстрее", UnitType::Settler, 0, ResType::Food, 0, 0, 1.2f, false},
    // Age III
    {8, 3, "2 Фальконета", "Артиллерия", "x2", "Батарея из 2 полевых пушек Фальконет", UnitType::Falconet, 2, ResType::Food, 0, 0, 1.0f, false},
    {9, 3, "8 Гвардейцев", "Армия", "x8", "Полк из 8 Мушкетёров к Ратуше", UnitType::Musketeer, 8, ResType::Food, 0, 0, 1.0f, false},
    {10, 3, "1000 Монет", "Ресурсы", "1000", "Королевская казна: 1000 Монет", UnitType::Settler, 0, ResType::Coin, 1000, 0, 1.0f, false},
    {11, 3, "Звёздный форт", "Крепость", "ФОРТ", "Мгновенно возводит Звёздный форт!", UnitType::Settler, 0, ResType::Food, 0, 0, 1.0f, true},
};

inline const UpgradeDef UPGRADE_DEFS[6] = {
    {0, "Охотничьи псы", "+25% к добыче Еды", 1, {0,65,65}, 12, BuildingType::Market},
    {1, "Пилорама", "+25% к рубке Дерева", 1, {100,0,75}, 12, BuildingType::Market},
    {2, "Золотые прииски", "+25% к добыче Монет", 2, {100,100,0}, 14, BuildingType::Market},
    {3, "Ветераны пехоты", "+20% ОЗ и урона пехоте", 3, {0,200,200}, 16, BuildingType::Barracks},
    {4, "Ветераны кавалерии", "+20% ОЗ и урона Гусарам", 3, {0,200,200}, 16, BuildingType::Stable},
    {5, "Осадная картечь", "+25% урона и радиуса пушкам", 3, {0,220,250}, 16, BuildingType::Foundry},
};

inline float xpNeededForShipment(int earned) {
    return std::round(280.0f + earned * 145.0f + std::pow(static_cast<float>(earned), 1.38f) * 32.0f);
}

} // namespace aoe
