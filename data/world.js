/* TripSync international dataset, grouped by continent.
   c = ISO 3166-1 alpha-2 code (used to draw the flag), tier = indicative cost tier for an Indian traveller
   (1 budget, 2 mid, 3 premium). Tags: same letters as india.js. */
window.TS_WORLD = [
{ cont: "Asia", countries: [
{ n: "Japan", c: "JP", best: "Mar–May, Oct–Nov", tier: 3, d: "Tokyo:Y|Kyoto:TS|Osaka:Y|Mount Fuji:MK|Hiroshima:T|Nara:TS|Hakone:GR|Nikko:T|Sapporo:Y|Okinawa:B|Kanazawa:T|Takayama:T|Himeji:T|Kobe:Y|Koyasan:S|Hokkaido:A|Nagano:M|Kamakura:TG" },
{ n: "Thailand", c: "TH", best: "Nov–Mar", tier: 1, d: "Bangkok:Y|Phuket:B|Chiang Mai:SK|Pattaya:BY|Krabi:B|Koh Samui:BO|Ayutthaya:T|Koh Phi Phi:B|Pai:HR|Hua Hin:BG|Chiang Rai:TS|Kanchanaburi:T|Koh Tao:BA|Sukhothai:T|Khao Yai National Park:W|Koh Lipe:BO|Railay Beach:BA" },
{ n: "Singapore", c: "SG", best: "Feb–Apr", tier: 3, d: "Marina Bay Sands:Y|Sentosa:BY|Gardens by the Bay:YR|Universal Studios Singapore:Y|Singapore Zoo:WY|Little India:T|Chinatown:T|Orchard Road:Y|Jurong Bird Park:WY|Pulau Ubin:KG|Clarke Quay:Y|Singapore Botanic Gardens:RG" },
{ n: "Malaysia", c: "MY", best: "Mar–Oct", tier: 1, d: "Kuala Lumpur:Y|Langkawi:BO|Penang:T|Malacca:T|Cameron Highlands:H|Genting Highlands:HY|Kota Kinabalu:B|Mount Kinabalu:KM|Sipadan:A|Perhentian Islands:B|Taman Negara:WK|Ipoh:T|Putrajaya:G|Redang Island:B" },
{ n: "Indonesia", c: "ID", best: "Apr–Oct", tier: 2, d: "Bali:BRO|Ubud:SR|Lombok:B|Gili Islands:B|Komodo National Park:WA|Yogyakarta:T|Borobudur:TS|Mount Bromo:MK|Raja Ampat:BA|Jakarta:Y|Nusa Penida:BA|Bandung:HG|Mount Rinjani:K|Labuan Bajo:A|Uluwatu:B|Seminyak:B|Kintamani:M" },
{ n: "Vietnam", c: "VN", best: "Feb–Apr", tier: 1, d: "Hanoi:T|Ho Chi Minh City:Y|Ha Long Bay:R|Da Nang:B|Hoi An:TR|Hue:T|Sapa:KH|Nha Trang:B|Phu Quoc:BO|Ninh Binh:T|Da Lat:HR|Mekong Delta:W|Phong Nha:A|Can Tho:G" },
{ n: "Sri Lanka", c: "LK", best: "Dec–Mar", tier: 1, d: "Colombo:Y|Kandy:ST|Galle:TB|Ella:KH|Sigiriya:T|Nuwara Eliya:H|Mirissa:B|Yala National Park:W|Anuradhapura:TS|Trincomalee:B|Arugam Bay:BA|Bentota:B|Polonnaruwa:T|Dambulla:TS|Horton Plains:KW|Unawatuna:B|Adam's Peak:KS|Udawalawe National Park:W" },
{ n: "Nepal", c: "NP", best: "Mar–May, Oct–Nov", tier: 1, d: "Kathmandu:TS|Pokhara:RK|Everest Base Camp:KM|Annapurna Circuit:KM|Chitwan National Park:W|Lumbini:S|Nagarkot:H|Bhaktapur:T|Langtang:K|Mustang:TA|Patan:T|Bandipur:HG|Poon Hill:K|Muktinath:S" },
{ n: "Bhutan", c: "BT", best: "Mar–May, Sep–Nov", tier: 3, d: "Thimphu:T|Paro:T|Punakha:T|Tiger's Nest Monastery:KS|Bumthang:S|Phobjikha Valley:WK|Haa Valley:K|Trongsa:T|Dochula Pass:M|Chele La Pass:M" },
{ n: "Maldives", c: "MV", best: "Nov–Apr", tier: 3, d: "Malé:T|Maafushi:B|Ari Atoll:BA|Baa Atoll:WB|Hulhumalé:B|North Malé Atoll:BO|Addu Atoll:B|Dhigurah:WB|Fulidhoo:B|Thulusdhoo:BA" },
{ n: "United Arab Emirates", c: "AE", best: "Nov–Mar", tier: 3, d: "Dubai:Y|Abu Dhabi:TY|Sharjah:T|Ras Al Khaimah:A|Fujairah:B|Al Ain:TW|Jebel Jais:AM|Hatta:KA|Burj Khalifa:Y|Palm Jumeirah:BY|Sheikh Zayed Grand Mosque:ST" },
{ n: "Turkey", c: "TR", best: "Apr–Jun, Sep–Oct", tier: 2, d: "Istanbul:T|Cappadocia:AR|Pamukkale:G|Antalya:B|Bodrum:B|Ephesus:T|Fethiye:BA|Izmir:T|Trabzon:H|Marmaris:B|Kas:BA|Ankara:T|Bursa:T|Oludeniz:BA" },
{ n: "South Korea", c: "KR", best: "Apr–Jun, Sep–Nov", tier: 3, d: "Seoul:Y|Busan:B|Jeju Island:BR|Gyeongju:T|Seoraksan National Park:KM|Jeonju:T|Suwon:T|Andong:T|Nami Island:R|Incheon:Y|Daegu:Y|Gangneung:B" },
{ n: "China", c: "CN", best: "Apr–Jun, Sep–Oct", tier: 2, d: "Beijing:T|Shanghai:Y|Great Wall of China:TK|Xi'an:T|Chengdu:W|Guilin:R|Zhangjiajie:KM|Hangzhou:R|Lijiang:T|Huangshan:KM|Yangshuo:A|Jiuzhaigou Valley:F|Suzhou:T|Guangzhou:Y|Chongqing:Y|Terracotta Army:T|Forbidden City:T" },
{ n: "Philippines", c: "PH", best: "Dec–May", tier: 1, d: "Manila:T|Palawan:BA|Boracay:B|Cebu:B|El Nido:BR|Siargao:BA|Bohol:WB|Coron:AB|Banaue Rice Terraces:K|Baguio:H|Vigan:T|Donsol:W|Puerto Princesa Underground River:W|Chocolate Hills:W" },
{ n: "Cambodia", c: "KH", best: "Nov–Mar", tier: 1, d: "Siem Reap:T|Angkor Wat:T|Phnom Penh:T|Sihanoukville:B|Kampot:GR|Koh Rong:B|Battambang:T|Mondulkiri:WK|Bayon Temple:T|Ta Prohm:T|Tonle Sap Lake:W" },
{ n: "Jordan", c: "JO", best: "Mar–May, Sep–Nov", tier: 2, d: "Petra:T|Wadi Rum:A|Amman:T|Dead Sea:G|Aqaba:BA|Jerash:T|Dana Biosphere Reserve:KW|Madaba:T|Mount Nebo:ST|Ajloun:T" },
{ n: "Hong Kong", c: "HK", best: "Oct–Dec", tier: 3, d: "Victoria Peak:Y|Hong Kong Disneyland:Y|Tian Tan Buddha:S|Lantau Island:K|Star Ferry:G|Ocean Park:Y|Temple Street:Y|Stanley:G|Sai Kung:BK|Lamma Island:G" },
{ n: "Uzbekistan", c: "UZ", best: "Apr–Jun, Sep–Oct", tier: 2, d: "Samarkand:T|Bukhara:T|Khiva:T|Tashkent:T|Registan:T|Shahrisabz:T|Chimgan Mountains:HK|Nukus:T" },
{ n: "Oman", c: "OM", best: "Oct–Mar", tier: 2, d: "Muscat:T|Wahiba Sands:A|Nizwa:T|Salalah:BG|Jebel Akhdar:HK|Wadi Shab:A|Sur:T|Musandam:A|Sultan Qaboos Grand Mosque:ST" }
]},
{ cont: "Europe", countries: [
{ n: "France", c: "FR", best: "Apr–Jun, Sep–Oct", tier: 3, d: "Paris:RT|Nice:B|Lyon:T|Marseille:B|Bordeaux:T|Mont Saint-Michel:T|Loire Valley:TR|Strasbourg:T|Provence:R|Cannes:B|Normandy:T|Versailles:T|Annecy:R|Chamonix:MA|Eiffel Tower:TR|Louvre Museum:T|Disneyland Paris:Y|Carcassonne:T" },
{ n: "Italy", c: "IT", best: "Apr–Jun, Sep–Oct", tier: 3, d: "Rome:T|Venice:RO|Florence:T|Milan:Y|Amalfi Coast:BRO|Naples:T|Pisa:T|Cinque Terre:BK|Lake Como:R|Tuscany:R|Sicily:BT|Dolomites:MK|Verona:R|Capri:BR|Pompeii:T|Bologna:T|Colosseum:T|Vatican City:ST|Turin:T|Sardinia:B" },
{ n: "Spain", c: "ES", best: "Apr–Jun, Sep–Oct", tier: 3, d: "Barcelona:Y|Madrid:T|Seville:T|Granada:T|Valencia:B|Ibiza:B|Mallorca:B|Malaga:B|San Sebastian:B|Toledo:T|Tenerife:B|Camino de Santiago:KS|Bilbao:T|Cordoba:T|Alhambra:T|Sagrada Familia:T|Canary Islands:B" },
{ n: "Switzerland", c: "CH", best: "Jun–Sep, Dec–Mar", tier: 3, d: "Zurich:Y|Lucerne:R|Interlaken:A|Zermatt:M|Geneva:Y|Jungfraujoch:M|Lausanne:T|Bern:T|St. Moritz:M|Lugano:R|Grindelwald:KM|Montreux:R|Lauterbrunnen:F|Davos:M|Mount Titlis:M|Rhine Falls:F|Matterhorn:MK|Basel:T" },
{ n: "Germany", c: "DE", best: "May–Sep", tier: 3, d: "Berlin:T|Munich:Y|Hamburg:Y|Neuschwanstein Castle:TR|Cologne:T|Heidelberg:RT|Frankfurt:Y|Black Forest:K|Rothenburg ob der Tauber:T|Dresden:T|Bavarian Alps:M|Nuremberg:T|Lake Constance:G|Brandenburg Gate:T" },
{ n: "United Kingdom", c: "GB", best: "May–Sep", tier: 3, d: "London:TY|Edinburgh:T|Scottish Highlands:KM|Oxford:T|Cambridge:T|Bath:T|Lake District:K|Stonehenge:T|Liverpool:T|Cotswolds:R|Manchester:Y|Isle of Skye:K|York:T|Giant's Causeway:W|Windsor Castle:T|Snowdonia:K|Cardiff:T|Belfast:T" },
{ n: "Greece", c: "GR", best: "Apr–Jun, Sep–Oct", tier: 2, d: "Athens:T|Santorini:BRO|Mykonos:B|Crete:BT|Rhodes:BT|Meteora:ST|Corfu:B|Delphi:T|Zakynthos:B|Naxos:B|Milos:B|Thessaloniki:T|Acropolis:T|Olympia:T" },
{ n: "Netherlands", c: "NL", best: "Apr–May", tier: 3, d: "Amsterdam:Y|Keukenhof:R|Rotterdam:Y|Utrecht:T|The Hague:T|Giethoorn:RG|Delft:T|Haarlem:T|Zaanse Schans:G|Kinderdijk:T" },
{ n: "Austria", c: "AT", best: "Jun–Sep, Dec–Mar", tier: 3, d: "Vienna:T|Salzburg:TR|Innsbruck:M|Hallstatt:R|Zell am See:M|Kitzbühel:M|Wachau Valley:R|Graz:T|Schönbrunn Palace:T|Grossglockner:MK" },
{ n: "Portugal", c: "PT", best: "Apr–Oct", tier: 2, d: "Lisbon:T|Porto:T|Sintra:TR|Algarve:B|Madeira:MW|Azores:WK|Évora:T|Lagos:B|Coimbra:T|Douro Valley:R|Cascais:BG|Nazaré:A|Fátima:S" },
{ n: "Czech Republic", c: "CZ", best: "Apr–Oct", tier: 2, d: "Prague:TR|Český Krumlov:T|Karlovy Vary:G|Brno:T|Kutná Hora:T|Bohemian Switzerland National Park:K|Olomouc:T|Plzeň:T" },
{ n: "Iceland", c: "IS", best: "Jun–Aug, Sep–Mar", tier: 3, d: "Reykjavik:Y|Blue Lagoon:R|Golden Circle:G|Vik:B|Jökulsárlón:W|Akureyri:G|Skógafoss:F|Landmannalaugar:K|Snæfellsnes:K|Gullfoss:F|Þingvellir National Park:WT|Seljalandsfoss:F" },
{ n: "Norway", c: "NO", best: "May–Sep", tier: 3, d: "Oslo:T|Bergen:T|Tromsø:AR|Geirangerfjord:R|Lofoten Islands:K|Preikestolen:K|Flåm:R|Trolltunga:K|Nordkapp:A|Stavanger:G|Ålesund:R" },
{ n: "Croatia", c: "HR", best: "May–Sep", tier: 2, d: "Dubrovnik:TB|Split:TB|Plitvice Lakes National Park:FW|Hvar:BR|Zagreb:T|Rovinj:R|Zadar:B|Korčula:B|Krka National Park:FW|Mljet:W" },
{ n: "Hungary", c: "HU", best: "Apr–Jun, Sep–Oct", tier: 2, d: "Budapest:T|Lake Balaton:BG|Eger:T|Szentendre:G|Pécs:T|Hollókő:T|Debrecen:G|Tokaj:R" },
{ n: "Ireland", c: "IE", best: "May–Sep", tier: 3, d: "Dublin:T|Cliffs of Moher:W|Ring of Kerry:K|Galway:T|Killarney National Park:WK|Dingle Peninsula:K|Giant's Causeway:W|Cork:T|Blarney Castle:T|Wild Atlantic Way:A" },
{ n: "Poland", c: "PL", best: "May–Sep", tier: 2, d: "Kraków:T|Warsaw:T|Gdańsk:T|Wrocław:T|Zakopane:HK|Auschwitz-Birkenau:T|Wieliczka Salt Mine:T|Tatra Mountains:MK" }
]},
{ cont: "North America", countries: [
{ n: "United States", c: "US", best: "Apr–Jun, Sep–Oct", tier: 3, d: "New York:Y|Los Angeles:Y|Las Vegas:Y|San Francisco:TY|Grand Canyon:AK|Miami:B|Yellowstone National Park:WK|Hawaii:BO|Orlando:Y|Washington DC:T|Chicago:Y|Niagara Falls:F|Yosemite National Park:K|Seattle:Y|New Orleans:T|Alaska:W|Boston:T|Zion National Park:KA|San Diego:B|Antelope Canyon:A|Golden Gate Bridge:T|Statue of Liberty:T|Death Valley:A|Monument Valley:A|Maui:BO|Nashville:Y" },
{ n: "Canada", c: "CA", best: "Jun–Sep, Dec–Mar", tier: 3, d: "Toronto:Y|Vancouver:Y|Niagara Falls Ontario:F|Banff National Park:MK|Jasper National Park:WM|Montreal:T|Quebec City:TR|Whistler:MA|Vancouver Island:W|Ottawa:T|Lake Louise:MR|Churchill:W|Calgary:Y|Halifax:T|Victoria:RG|Okanagan Valley:R" },
{ n: "Mexico", c: "MX", best: "Nov–Apr", tier: 2, d: "Mexico City:T|Cancún:B|Tulum:BT|Playa del Carmen:B|Oaxaca:T|Chichén Itzá:T|Los Cabos:B|Guanajuato:T|Puerto Vallarta:B|Cozumel:BA|Teotihuacán:T|San Miguel de Allende:RT|Isla Mujeres:B|Palenque:T|Copper Canyon:KA" },
{ n: "Cuba", c: "CU", best: "Nov–Apr", tier: 2, d: "Havana:T|Varadero:B|Trinidad:T|Viñales:KR|Cienfuegos:T|Santiago de Cuba:T|Cayo Coco:B|Cayo Largo:B" },
{ n: "Costa Rica", c: "CR", best: "Dec–Apr", tier: 2, d: "San José:T|Arenal Volcano:AW|Monteverde Cloud Forest:WK|Manuel Antonio National Park:BW|Tortuguero:W|Guanacaste:B|La Fortuna:AF|Puerto Viejo:B|Corcovado National Park:WK|Rincón de la Vieja:KA|Santa Teresa:BA" },
{ n: "Jamaica", c: "JM", best: "Nov–Apr", tier: 2, d: "Montego Bay:B|Negril:BRO|Kingston:T|Ocho Rios:BF|Blue Mountains:KH|Port Antonio:B|Dunn's River Falls:F|Treasure Beach:B" },
{ n: "Bahamas", c: "BS", best: "Dec–Apr", tier: 3, d: "Nassau:BY|Paradise Island:BY|Exuma:BW|Grand Bahama:B|Eleuthera:B|Harbour Island:BR|Andros:A" },
{ n: "Dominican Republic", c: "DO", best: "Dec–Apr", tier: 2, d: "Punta Cana:B|Santo Domingo:T|Puerto Plata:B|Samaná:BW|Saona Island:B|Bayahibe:B|Jarabacoa:KA|Cabarete:BA" },
{ n: "Panama", c: "PA", best: "Dec–Apr", tier: 2, d: "Panama City:T|Panama Canal:T|Bocas del Toro:BA|San Blas Islands:B|Boquete:KH|Pearl Islands:B|El Valle de Antón:HK" }
]},
{ cont: "South America", countries: [
{ n: "Brazil", c: "BR", best: "Apr–Oct", tier: 2, d: "Rio de Janeiro:BT|São Paulo:Y|Iguazu Falls:F|Salvador:TB|Amazon Rainforest:WA|Florianópolis:B|Fernando de Noronha:BW|Pantanal:W|Lençóis Maranhenses National Park:A|Paraty:TB|Brasília:T|Christ the Redeemer:T|Sugarloaf Mountain:G|Ipanema Beach:B|Copacabana:B" },
{ n: "Argentina", c: "AR", best: "Sep–Nov, Mar–May", tier: 2, d: "Buenos Aires:T|Patagonia:KM|Iguazu Falls Argentina:F|Mendoza:R|Ushuaia:A|El Calafate:M|Bariloche:HM|Salta:T|Perito Moreno Glacier:M|El Chaltén:KM|Cordoba:T|Tierra del Fuego:A" },
{ n: "Peru", c: "PE", best: "May–Sep", tier: 2, d: "Machu Picchu:TK|Cusco:T|Lima:Y|Sacred Valley:KT|Rainbow Mountain:KM|Arequipa:T|Lake Titicaca:S|Colca Canyon:KW|Huacachina:A|Iquitos:W|Inca Trail:K|Paracas:W|Nazca Lines:T" },
{ n: "Chile", c: "CL", best: "Nov–Mar", tier: 2, d: "Santiago:Y|Torres del Paine National Park:KM|Atacama Desert:A|Easter Island:T|Valparaíso:T|Patagonia Chile:K|Pucón:A|San Pedro de Atacama:A|Chiloé Island:G|Puerto Natales:K" },
{ n: "Colombia", c: "CO", best: "Dec–Mar", tier: 2, d: "Bogotá:T|Medellín:Y|Cartagena:TBR|Tayrona National Natural Park:BW|Cocora Valley:K|Santa Marta:B|Coffee Region:R|Guatapé:G|San Andrés:B|Villa de Leyva:TR" },
{ n: "Ecuador", c: "EC", best: "Jun–Sep", tier: 2, d: "Quito:T|Galápagos Islands:WB|Cuenca:T|Baños:AF|Cotopaxi:MK|Amazon Rainforest Ecuador:W|Otavalo:T|Mindo:WK" },
{ n: "Bolivia", c: "BO", best: "May–Oct", tier: 1, d: "La Paz:T|Salar de Uyuni:A|Lake Titicaca Bolivia:S|Sucre:T|Copacabana:S|Potosí:T|Death Road:A|Madidi National Park:W" }
]},
{ cont: "Africa", countries: [
{ n: "Egypt", c: "EG", best: "Oct–Apr", tier: 2, d: "Cairo:T|Giza Pyramids:T|Luxor:T|Aswan:TR|Sharm El Sheikh:BA|Hurghada:B|Alexandria:T|Abu Simbel:T|Siwa Oasis:A|Dahab:BA|Nile Cruise:R|Valley of the Kings:T|Karnak Temple:T" },
{ n: "Morocco", c: "MA", best: "Mar–May, Sep–Nov", tier: 2, d: "Marrakech:T|Fes:T|Chefchaouen:R|Casablanca:Y|Merzouga:A|Essaouira:BT|Atlas Mountains:KM|Rabat:T|Tangier:T|Aït Benhaddou:T|Ouarzazate:T|Agadir:B" },
{ n: "South Africa", c: "ZA", best: "May–Sep, Nov–Mar", tier: 2, d: "Cape Town:Y|Kruger National Park:W|Johannesburg:T|Garden Route:AB|Durban:B|Table Mountain:KM|Stellenbosch:R|Drakensberg:KM|Robben Island:T|Hermanus:W|Cape of Good Hope:W|Sun City:Y" },
{ n: "Kenya", c: "KE", best: "Jul–Oct", tier: 2, d: "Masai Mara:W|Nairobi National Park:W|Amboseli National Park:W|Mombasa:B|Diani Beach:B|Lake Nakuru:W|Mount Kenya:KM|Lamu:TB|Tsavo National Park:W|Naivasha:G" },
{ n: "Tanzania", c: "TZ", best: "Jun–Oct", tier: 2, d: "Serengeti National Park:W|Mount Kilimanjaro:KM|Zanzibar:BO|Ngorongoro Crater:W|Arusha:W|Tarangire National Park:W|Stone Town:T|Lake Manyara:W|Pemba Island:B" },
{ n: "Mauritius", c: "MU", best: "May–Dec", tier: 3, d: "Port Louis:T|Le Morne:BA|Grand Baie:B|Chamarel:F|Flic en Flac:B|Black River Gorges National Park:KW|Belle Mare:BO|Île aux Cerfs:B|Trou aux Biches:B|Pamplemousses Botanical Garden:G" },
{ n: "Seychelles", c: "SC", best: "Apr–May, Oct–Nov", tier: 3, d: "Mahé:B|Praslin:B|La Digue:BRO|Anse Source d'Argent:B|Vallée de Mai:W|Curieuse Island:W|Victoria:G|Beau Vallon:B|Silhouette Island:KW" },
{ n: "Namibia", c: "NA", best: "May–Oct", tier: 2, d: "Sossusvlei:A|Etosha National Park:W|Windhoek:G|Swakopmund:A|Skeleton Coast:A|Fish River Canyon:K|Walvis Bay:W|Deadvlei:A|Damaraland:W" },
{ n: "Botswana", c: "BW", best: "May–Oct", tier: 3, d: "Okavango Delta:W|Chobe National Park:W|Makgadikgadi Pans:A|Moremi Game Reserve:W|Kalahari Desert:A|Victoria Falls Area:F" },
{ n: "Zimbabwe", c: "ZW", best: "May–Oct", tier: 2, d: "Victoria Falls:F|Hwange National Park:W|Lake Kariba:G|Mana Pools National Park:W|Great Zimbabwe:T|Matobo Hills:KT" },
{ n: "Tunisia", c: "TN", best: "Mar–May, Sep–Nov", tier: 1, d: "Tunis:T|Carthage:T|Sidi Bou Said:RG|Djerba:B|Sahara Douz:A|Hammamet:B|El Djem:T|Kairouan:ST" }
]},
{ cont: "Australia and Oceania", countries: [
{ n: "Australia", c: "AU", best: "Sep–Nov, Mar–May", tier: 3, d: "Sydney:Y|Melbourne:Y|Great Barrier Reef:BAW|Gold Coast:BY|Uluru:SA|Perth:B|Cairns:A|Tasmania:WK|Great Ocean Road:AR|Brisbane:Y|Whitsunday Islands:BRO|Blue Mountains:K|Kakadu National Park:W|Adelaide:T|Byron Bay:B|Daintree Rainforest:W|Sydney Opera House:T|Fraser Island:WA|Margaret River:R|Ningaloo Reef:BW" },
{ n: "New Zealand", c: "NZ", best: "Dec–Mar", tier: 3, d: "Auckland:Y|Queenstown:A|Rotorua:G|Milford Sound:FR|Wellington:T|Christchurch:G|Fiordland National Park:K|Bay of Islands:B|Hobbiton:Y|Fox Glacier:MK|Lake Tekapo:R|Abel Tasman National Park:KB|Franz Josef Glacier:MK|Kaikoura:W|Mount Cook:MK|Wanaka:A|Taupō:A" },
{ n: "Fiji", c: "FJ", best: "May–Oct", tier: 3, d: "Nadi:B|Denarau Island:B|Mamanuca Islands:BO|Yasawa Islands:B|Suva:T|Taveuni:WF|Coral Coast:B|Pacific Harbour:A" },
{ n: "French Polynesia", c: "PF", best: "May–Oct", tier: 3, d: "Bora Bora:BO|Tahiti:B|Moorea:BR|Rangiroa:BA|Huahine:B|Tetiaroa:B" },
{ n: "Papua New Guinea", c: "PG", best: "May–Oct", tier: 2, d: "Port Moresby:T|Kokoda Track:K|Rabaul:A|Milne Bay:BA|Madang:B|Mount Wilhelm:KM" }
]}
];
