package com.foodfind.service;

import com.foodfind.dto.AdminLoginRequest;
import com.foodfind.dto.AdminLoginResponse;
import com.foodfind.dto.MenuItemDto;
import com.foodfind.dto.RestaurantDto;
import com.foodfind.model.FoodType;
import com.foodfind.model.ItemCategory;
import com.foodfind.model.MenuItem;
import com.foodfind.model.Restaurant;
import com.foodfind.model.SpiceLevel;
import com.foodfind.repository.MenuItemRepository;
import com.foodfind.repository.RestaurantRepository;
import org.springframework.beans.factory.annotation.Value;
import com.foodfind.dto.UrlImportResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import jakarta.annotation.PostConstruct;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class AdminService {

    private final RestaurantRepository restaurantRepository;
    private final MenuItemRepository menuItemRepository;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder(12);

    @Value("${admin.username}")
    private String adminUsername;

    /** Store this as a BCrypt hash in env var / config for production.
     *  If stored as plaintext it will be hashed at startup automatically. */
    @Value("${admin.password}")
    private String adminPasswordRaw;

    @Value("${gemini.api.key:}")
    private String geminiApiKey;

    @Value("${google.places.api.key:}")
    private String googlePlacesApiKey;

    // Resolved at startup: always stored as a BCrypt hash in memory
    private String adminPasswordHash;

    /** Active session map: token -> expiry epoch ms (8-hour sessions) */
    private final Map<String, Long> activeSessions = new ConcurrentHashMap<>();
    private static final long SESSION_TTL_MS = 8L * 60 * 60 * 1000; // 8 hours

    public AdminService(RestaurantRepository restaurantRepository, MenuItemRepository menuItemRepository) {
        this.restaurantRepository = restaurantRepository;
        this.menuItemRepository = menuItemRepository;
    }

    @PostConstruct
    private void initPasswordHash() {
        if (adminUsername == null || adminUsername.isBlank() || adminPasswordRaw == null || adminPasswordRaw.isBlank()) {
            throw new IllegalStateException(
                    "ADMIN_USERNAME and ADMIN_PASSWORD environment variables must be set and non-blank."
            );
        }
        // If the configured password already looks like a BCrypt hash, use it as-is.
        // Otherwise hash it now — this lets you upgrade to a hashed value in properties later.
        if (adminPasswordRaw.startsWith("$2")) {
            adminPasswordHash = adminPasswordRaw;
        } else {
            adminPasswordHash = passwordEncoder.encode(adminPasswordRaw);
        }
        System.out.println("[AdminService] Admin auth initialised. BCrypt hashing active. Sessions expire in 8 hours.");
    }

    // -------------------------------------------------------------------------
    // Authentication
    // -------------------------------------------------------------------------

    public AdminLoginResponse authenticate(AdminLoginRequest request) {
        if (request == null || request.getUsername() == null || request.getPassword() == null) {
            return new AdminLoginResponse(false, null, null, "Username and password are required.");
        }

        boolean usernameMatch = adminUsername.equalsIgnoreCase(request.getUsername().trim());
        boolean passwordMatch = passwordEncoder.matches(request.getPassword().trim(), adminPasswordHash);

        if (usernameMatch && passwordMatch) {
            // Generate a cryptographically random 64-char session token
            String sessionToken = UUID.randomUUID().toString().replace("-", "")
                    + UUID.randomUUID().toString().replace("-", "");
            long expiry = System.currentTimeMillis() + SESSION_TTL_MS;
            activeSessions.put(sessionToken, expiry);

            // Purge any expired sessions while we're here
            purgeExpiredSessions();

            return new AdminLoginResponse(true, sessionToken, adminUsername,
                    "Login successful. Session valid for 8 hours.");
        }

        return new AdminLoginResponse(false, null, null, "Invalid username or password.");
    }

    public boolean isValidToken(String token) {
        if (token == null) return false;
        String t = token.trim();
        if (t.startsWith("Bearer ")) t = t.substring(7).trim();
        Long expiry = activeSessions.get(t);
        if (expiry == null) return false;
        if (System.currentTimeMillis() > expiry) {
            activeSessions.remove(t);
            return false;
        }
        return true;
    }

    public boolean logout(String token) {
        if (token == null) return false;
        String t = token.trim();
        if (t.startsWith("Bearer ")) t = t.substring(7).trim();
        return activeSessions.remove(t) != null;
    }

    private void purgeExpiredSessions() {
        long now = System.currentTimeMillis();
        activeSessions.entrySet().removeIf(e -> now > e.getValue());
    }

    @Transactional(readOnly = true)
    public List<RestaurantDto> getAllRestaurantsWithMenus() {
        return restaurantRepository.findAllWithMenuItems().stream()
                .map(this::mapRestaurantToDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public RestaurantDto createRestaurant(RestaurantDto dto) {
        Restaurant restaurant = new Restaurant();
        updateRestaurantFields(restaurant, dto);
        Restaurant saved = restaurantRepository.save(restaurant);
        return mapRestaurantToDto(saved);
    }

    @Transactional
    public Optional<RestaurantDto> updateRestaurant(Long id, RestaurantDto dto) {
        return restaurantRepository.findById(id).map(restaurant -> {
            updateRestaurantFields(restaurant, dto);
            Restaurant saved = restaurantRepository.save(restaurant);
            return mapRestaurantToDto(saved);
        });
    }

    @Transactional
    public boolean deleteRestaurant(Long id) {
        if (restaurantRepository.existsById(id)) {
            restaurantRepository.deleteById(id);
            return true;
        }
        return false;
    }

    @Transactional
    public Optional<MenuItemDto> addMenuItem(Long restaurantId, MenuItemDto dto) {
        return restaurantRepository.findById(restaurantId).map(restaurant -> {
            MenuItem item = new MenuItem();
            item.setRestaurant(restaurant);
            updateMenuItemFields(item, dto);
            restaurant.addMenuItem(item);
            MenuItem saved = menuItemRepository.save(item);
            return mapMenuItemToDto(saved);
        });
    }

    @Transactional
    public Optional<MenuItemDto> updateMenuItem(Long itemId, MenuItemDto dto) {
        return menuItemRepository.findById(itemId).map(item -> {
            updateMenuItemFields(item, dto);
            MenuItem saved = menuItemRepository.save(item);
            return mapMenuItemToDto(saved);
        });
    }

    @Transactional
    public boolean deleteMenuItem(Long itemId) {
        return menuItemRepository.findById(itemId).map(item -> {
            Restaurant restaurant = item.getRestaurant();
            if (restaurant != null) {
                restaurant.getMenuItems().remove(item);
            }
            menuItemRepository.delete(item);
            return true;
        }).orElse(false);
    }

    @Transactional
    public List<MenuItemDto> addMenuItemsBulk(Long restaurantId, List<MenuItemDto> dtos) {
        if (dtos == null || dtos.isEmpty()) {
            return Collections.emptyList();
        }
        Optional<Restaurant> opt = restaurantRepository.findById(restaurantId);
        if (opt.isEmpty()) {
            return Collections.emptyList();
        }

        Restaurant restaurant = opt.get();
        List<MenuItem> toSave = new ArrayList<>();

        for (MenuItemDto dto : dtos) {
            if (dto.getName() == null || dto.getName().trim().isEmpty()) continue;
            MenuItem item = new MenuItem();
            item.setRestaurant(restaurant);
            updateMenuItemFields(item, dto);
            restaurant.addMenuItem(item);
            toSave.add(item);
        }

        List<MenuItem> saved = menuItemRepository.saveAll(toSave);
        return saved.stream().map(this::mapMenuItemToDto).collect(Collectors.toList());
    }

    public UrlImportResponse extractFromUrl(String url) {
        UrlImportResponse resp = new UrlImportResponse();
        if (url == null || url.trim().isEmpty()) {
            resp.setSuccess(false);
            resp.setMessage("A valid URL is required.");
            return resp;
        }

        String targetUrl = url.trim();
        if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
            targetUrl = "https://" + targetUrl;
        }

        try {
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(10))
                    .followRedirects(HttpClient.Redirect.ALWAYS)
                    .build();

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(targetUrl))
                    .timeout(Duration.ofSeconds(12))
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36")
                    .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8")
                    .header("Accept-Language", "en-US,en;q=0.9")
                    .GET()
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 403 || response.statusCode() == 503 ||
                (response.body() != null && response.body().contains("Attention Required! | Cloudflare"))) {
                resp.setSuccess(false);
                resp.setBlocked(true);
                resp.setMessage("Website bot protection prevented automated fetch. Please copy the menu text or HTML from your browser and paste it in the Smart Paste box!");
                return resp;
            }

            if (response.statusCode() >= 400) {
                resp.setSuccess(false);
                resp.setMessage("Failed to access URL (HTTP " + response.statusCode() + "). You can copy and paste the menu text instead.");
                return resp;
            }

            String html = response.body();
            if (html == null || html.isEmpty()) {
                resp.setSuccess(false);
                resp.setMessage("Received empty response from URL.");
                return resp;
            }

            // 1. Try extracting Schema.org JSON-LD (<script type="application/ld+json">)
            ObjectMapper mapper = new ObjectMapper();
            Pattern jsonLdPattern = Pattern.compile("<script[^>]*type=[\"']application/ld\\+json[\"'][^>]*>(.*?)</script>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
            Matcher matcher = jsonLdPattern.matcher(html);

            while (matcher.find()) {
                try {
                    String jsonContent = matcher.group(1).trim();
                    JsonNode root = mapper.readTree(jsonContent);
                    if (root.isArray()) {
                        for (JsonNode node : root) {
                            parseJsonLdNode(node, resp);
                        }
                    } else {
                        parseJsonLdNode(root, resp);
                    }
                } catch (Exception ignored) {}
            }

            // 2. Extract title if restaurant name not found yet
            if (resp.getRestaurantName() == null || resp.getRestaurantName().isEmpty()) {
                Pattern titlePattern = Pattern.compile("<title>(.*?)</title>", Pattern.CASE_INSENSITIVE);
                Matcher mTitle = titlePattern.matcher(html);
                if (mTitle.find()) {
                    String rawTitle = mTitle.group(1).trim();
                    String cleanTitle = rawTitle.split("\\|")[0].split("–")[0].split("-")[0].trim();
                    resp.setRestaurantName(cleanTitle);
                }
            }

            // 3. If no menu items found via JSON-LD, strip HTML tags and parse text lines
            if (resp.getMenuItems() == null || resp.getMenuItems().isEmpty()) {
                String plainText = html.replaceAll("<style[^>]*>.*?</style>", "")
                                       .replaceAll("<script[^>]*>.*?</script>", "")
                                       .replaceAll("<[^>]+>", "\n")
                                       .replaceAll("&nbsp;", " ")
                                       .replaceAll("&amp;", "&");
                List<MenuItemDto> items = parseTextToMenuItems(plainText);
                resp.setMenuItems(items);
            }

            resp.setSuccess(true);
            resp.setMessage("Successfully extracted " + (resp.getMenuItems() != null ? resp.getMenuItems().size() : 0) + " items.");
            return resp;

        } catch (Exception e) {
            resp.setSuccess(false);
            resp.setMessage("Error fetching URL: " + e.getMessage() + ". Try copying the menu text and using the Smart Paste box.");
            return resp;
        }
    }

    private void parseJsonLdNode(JsonNode node, UrlImportResponse resp) {
        if (node == null) return;
        String type = node.path("@type").asText("");
        if ("Restaurant".equalsIgnoreCase(type) || "FoodEstablishment".equalsIgnoreCase(type)) {
            if (node.hasNonNull("name")) resp.setRestaurantName(node.path("name").asText());
            if (node.hasNonNull("servesCuisine")) {
                JsonNode cuisineNode = node.path("servesCuisine");
                if (cuisineNode.isArray()) {
                    List<String> cuisines = new ArrayList<>();
                    cuisineNode.forEach(c -> cuisines.add(c.asText()));
                    resp.setCuisine(String.join(", ", cuisines));
                } else {
                    resp.setCuisine(cuisineNode.asText());
                }
            }
            if (node.hasNonNull("image")) {
                JsonNode imgNode = node.path("image");
                resp.setImageUrl(imgNode.isArray() ? imgNode.get(0).asText() : imgNode.asText());
            }
            if (node.hasNonNull("address")) {
                JsonNode addr = node.path("address");
                resp.setAddress(addr.path("streetAddress").asText(addr.path("addressLocality").asText("")));
                resp.setArea(addr.path("addressLocality").asText(""));
                resp.setCity(addr.path("addressRegion").asText(""));
            }
            if (node.hasNonNull("aggregateRating")) {
                resp.setRating(node.path("aggregateRating").path("ratingValue").asDouble(4.2));
            }
            if (node.has("hasMenu")) {
                parseMenuNode(node.path("hasMenu"), resp);
            }
        }
        if (node.has("hasMenuItem")) {
            parseMenuItemList(node.path("hasMenuItem"), resp);
        }
    }

    private void parseMenuNode(JsonNode menuNode, UrlImportResponse resp) {
        if (menuNode == null) return;
        if (menuNode.isArray()) {
            menuNode.forEach(n -> parseMenuNode(n, resp));
        } else if (menuNode.has("hasMenuItem")) {
            parseMenuItemList(menuNode.path("hasMenuItem"), resp);
        } else if (menuNode.has("hasMenuSection")) {
            JsonNode sections = menuNode.path("hasMenuSection");
            if (sections.isArray()) {
                sections.forEach(s -> parseMenuNode(s, resp));
            }
        }
    }

    private void parseMenuItemList(JsonNode itemsNode, UrlImportResponse resp) {
        if (itemsNode == null) return;
        List<MenuItemDto> list = resp.getMenuItems();
        if (itemsNode.isArray()) {
            for (JsonNode item : itemsNode) {
                String name = item.path("name").asText("").trim();
                if (name.isEmpty()) continue;
                double price = 100.0;
                if (item.has("offers")) {
                    price = item.path("offers").path("price").asDouble(100.0);
                } else if (item.has("price")) {
                    price = item.path("price").asDouble(100.0);
                }
                String desc = item.path("description").asText("");
                MenuItemDto dto = buildInferredMenuItem(name, desc, price);
                list.add(dto);
            }
        }
    }

    public List<MenuItemDto> parseTextToMenuItems(String text) {
        if (text == null || text.trim().isEmpty()) {
            return Collections.emptyList();
        }

        List<MenuItemDto> results = new ArrayList<>();
        String[] lines = text.split("\\r?\\n");

        Pattern linePattern = Pattern.compile("^(.*?)(?:\\s*[-:–—=]+\\s*|\\s+)(?:₹|Rs\\.?|INR)?\\s*(\\d{2,5}(?:\\.\\d{1,2})?)\\s*$", Pattern.CASE_INSENSITIVE);

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty() || line.length() < 3 || line.length() > 100) continue;

            String lower = line.toLowerCase();
            if (lower.startsWith("http") || lower.contains("add to cart") || lower.contains("order online") ||
                lower.contains("pure veg") || lower.contains("bestseller") || lower.contains("recommended") ||
                lower.contains("copyright") || lower.contains("terms of service") || lower.contains("delivery time")) {
                continue;
            }

            Matcher m = linePattern.matcher(line);
            if (m.find()) {
                String name = m.group(1).trim().replaceAll("^[^a-zA-Z0-9]+", "").trim();
                double price;
                try {
                    price = Double.parseDouble(m.group(2).trim());
                } catch (Exception e) {
                    continue;
                }

                if (name.length() >= 2 && price >= 10.0 && price <= 5000.0) {
                    results.add(buildInferredMenuItem(name, "", price));
                }
            }
        }

        return results.stream().limit(150).collect(Collectors.toList());
    }

    private MenuItemDto buildInferredMenuItem(String name, String desc, double price) {
        MenuItemDto dto = new MenuItemDto();
        dto.setName(name);
        dto.setDescription(desc != null && !desc.isEmpty() ? desc : "Freshly prepared house specialty.");
        dto.setPrice(price);

        String lower = name.toLowerCase();

        // Infer FoodType
        if (lower.contains("chicken") || lower.contains("mutton") || lower.contains("fish") ||
            lower.contains("prawn") || lower.contains("seafood") || lower.contains("beef") ||
            lower.contains("natukodi") || lower.contains("keema") || lower.contains("kodi") ||
            lower.contains("lamb") || lower.contains("wings") || lower.contains("faham")) {
            dto.setFoodType(FoodType.NON_VEG);
        } else if (lower.contains("egg") || lower.contains("omelette") || lower.contains("anda")) {
            dto.setFoodType(FoodType.EGGETARIAN);
        } else {
            dto.setFoodType(FoodType.VEG);
        }

        // Infer ItemCategory
        if (lower.contains("biryani") || lower.contains("rice") || lower.contains("mandi") ||
            lower.contains("pulao") || lower.contains("pulav") || lower.contains("thali") ||
            lower.contains("meal") || lower.contains("curry") || lower.contains("gravy") ||
            lower.contains("masala") || lower.contains("roti") || lower.contains("naan") ||
            lower.contains("kulcha") || lower.contains("pizza") || lower.contains("burger") ||
            lower.contains("pasta") || lower.contains("noodles")) {
            dto.setCategory(ItemCategory.MAIN);
        } else if (lower.contains("starter") || lower.contains("65") || lower.contains("fry") ||
                   lower.contains("tikka") || lower.contains("kebab") || lower.contains("roast") ||
                   lower.contains("crispy") || lower.contains("manchurian") || lower.contains("chilli") ||
                   lower.contains("soup")) {
            dto.setCategory(ItemCategory.STARTER);
        } else if (lower.contains("roll") || lower.contains("shawarma") || lower.contains("frankie") ||
                   lower.contains("sandwich") || lower.contains("wrap") || lower.contains("idli") ||
                   lower.contains("dosa") || lower.contains("vada") || lower.contains("samosa") ||
                   lower.contains("snack") || lower.contains("tiffin")) {
            dto.setCategory(ItemCategory.QUICK_BITE);
        } else if (lower.contains("chai") || lower.contains("tea") || lower.contains("coffee") ||
                   lower.contains("shake") || lower.contains("mojito") || lower.contains("soda") ||
                   lower.contains("coke") || lower.contains("pepsi") || lower.contains("sprite") ||
                   lower.contains("thums") || lower.contains("water") || lower.contains("beverage") ||
                   lower.contains("lassi") || lower.contains("juice")) {
            dto.setCategory(ItemCategory.BEVERAGE);
        } else if (lower.contains("dessert") || lower.contains("sweet") || lower.contains("halwa") ||
                   lower.contains("jamun") || lower.contains("kulfi") || lower.contains("ice cream") ||
                   lower.contains("brownie") || lower.contains("cake") || lower.contains("delight") ||
                   lower.contains("meetha") || lower.contains("kunafa")) {
            dto.setCategory(ItemCategory.DESSERT);
        } else {
            dto.setCategory(ItemCategory.MAIN);
        }

        // Infer Serving Capacity
        if (dto.getCategory() == ItemCategory.MAIN) {
            dto.setServingCapacity(lower.contains("biryani") || lower.contains("mandi") || lower.contains("thali") || lower.contains("pizza") ? 1.5 : 1.0);
        } else if (dto.getCategory() == ItemCategory.STARTER || dto.getCategory() == ItemCategory.QUICK_BITE) {
            dto.setServingCapacity(1.0);
        } else if (dto.getCategory() == ItemCategory.DESSERT) {
            dto.setServingCapacity(0.5);
        } else {
            dto.setServingCapacity(0.25);
        }

        // Infer Spice Level
        if (lower.contains("extra spicy") || lower.contains("fiery") || lower.contains("guntur") || lower.contains("karam")) {
            dto.setSpiceLevel(SpiceLevel.EXTRA_SPICY);
        } else if (lower.contains("spicy") || lower.contains("chilli") || lower.contains("pepper") || lower.contains("65") || lower.contains("schezwan")) {
            dto.setSpiceLevel(SpiceLevel.SPICY);
        } else if (dto.getCategory() == ItemCategory.DESSERT || dto.getCategory() == ItemCategory.BEVERAGE || lower.contains("butter") || lower.contains("sweet")) {
            dto.setSpiceLevel(SpiceLevel.MILD);
        } else {
            dto.setSpiceLevel(SpiceLevel.MEDIUM);
        }

        dto.setIsSignature(lower.contains("special") || lower.contains("signature") || lower.contains("famous") || lower.contains("potlam"));
        dto.setIsPopular(lower.contains("biryani") || lower.contains("65") || lower.contains("thali"));
        dto.setTags(dto.getFoodType().name());

        return dto;
    }

    private void updateRestaurantFields(Restaurant r, RestaurantDto dto) {
        r.setName(dto.getName());
        r.setCuisine(dto.getCuisine());
        r.setAddress(dto.getAddress());
        r.setArea(dto.getArea());
        r.setLatitude(dto.getLatitude() != null ? dto.getLatitude() : 17.4933);
        r.setLongitude(dto.getLongitude() != null ? dto.getLongitude() : 78.3914);
        r.setRating(dto.getRating() != null ? dto.getRating() : 4.0);
        r.setReviewCount(dto.getReviewCount() != null ? dto.getReviewCount() : 100);
        r.setPriceRange(dto.getPriceRange() != null ? dto.getPriceRange() : "₹₹");
        r.setIsTrending(Boolean.TRUE.equals(dto.getIsTrending()));
        r.setIsHiddenGem(Boolean.TRUE.equals(dto.getIsHiddenGem()));
        r.setImageUrl(dto.getImageUrl());
        r.setOpeningHours(dto.getOpeningHours() != null ? dto.getOpeningHours() : "11:00 AM - 11:00 PM");
        r.setPhone(dto.getPhone());
        r.setDescription(dto.getDescription());
    }

    private void updateMenuItemFields(MenuItem item, MenuItemDto dto) {
        item.setName(dto.getName());
        item.setDescription(dto.getDescription());
        item.setPrice(dto.getPrice() != null ? dto.getPrice() : 100.0);
        item.setFoodType(dto.getFoodType() != null ? dto.getFoodType() : FoodType.VEG);
        item.setCategory(dto.getCategory() != null ? dto.getCategory() : ItemCategory.MAIN);
        item.setSpiceLevel(dto.getSpiceLevel() != null ? dto.getSpiceLevel() : SpiceLevel.MEDIUM);
        item.setServingCapacity(dto.getServingCapacity() != null ? dto.getServingCapacity() : 1.0);
        item.setIsPopular(Boolean.TRUE.equals(dto.getIsPopular()));
        item.setIsSignature(Boolean.TRUE.equals(dto.getIsSignature()));
        item.setTags(dto.getTags());
        item.setImageUrl(dto.getImageUrl());
    }

    private RestaurantDto mapRestaurantToDto(Restaurant r) {
        RestaurantDto dto = new RestaurantDto();
        dto.setId(r.getId());
        dto.setName(r.getName());
        dto.setCuisine(r.getCuisine());
        dto.setAddress(r.getAddress());
        dto.setArea(r.getArea());
        dto.setLatitude(r.getLatitude());
        dto.setLongitude(r.getLongitude());
        dto.setRating(r.getRating());
        dto.setReviewCount(r.getReviewCount());
        dto.setPriceRange(r.getPriceRange());
        dto.setIsTrending(r.getIsTrending());
        dto.setIsHiddenGem(r.getIsHiddenGem());
        dto.setImageUrl(r.getImageUrl());
        dto.setOpeningHours(r.getOpeningHours());
        dto.setPhone(r.getPhone());
        dto.setDescription(r.getDescription());

        if (r.getMenuItems() != null) {
            dto.setMenuItems(r.getMenuItems().stream()
                    .map(this::mapMenuItemToDto)
                    .collect(Collectors.toList()));
        }
        return dto;
    }

    private MenuItemDto mapMenuItemToDto(MenuItem m) {
        return new MenuItemDto(
                m.getId(),
                m.getName(),
                m.getDescription(),
                m.getPrice(),
                m.getFoodType(),
                m.getCategory(),
                m.getSpiceLevel(),
                m.getServingCapacity(),
                m.getIsPopular(),
                m.getIsSignature(),
                m.getTags(),
                m.getImageUrl()
        );
    }

    public List<MenuItemDto> scanMenuImageWithGemini(String imageBase64, String mimeType, String overrideApiKey) throws Exception {
        String key = (overrideApiKey != null && !overrideApiKey.isBlank()) ? overrideApiKey.trim() : geminiApiKey;
        if (key == null || key.isBlank()) {
            throw new IllegalStateException("Gemini API key not configured on server. Set GEMINI_API_KEY on Render or paste a custom key.");
        }
        if (imageBase64 == null || imageBase64.isBlank()) {
            throw new IllegalArgumentException("Menu image data is required.");
        }

        String resolvedMime = (mimeType != null && !mimeType.isBlank()) ? mimeType : "image/jpeg";
        String prompt = """
                You are an expert restaurant menu digitizer.
                Examine this restaurant menu card image and extract ALL dishes, beverages, and items.
                For every item, determine:
                - "name": The clean dish title (e.g. "Chicken Dum Biryani", "Paneer 65")
                - "description": A brief description or ingredients if mentioned, otherwise a short appetizing summary.
                - "price": The exact numerical price in INR (e.g. 260). If multiple sizes exist (Half/Full), extract as separate items or pick the standard/full price.
                - "foodType": STRICTLY one of "VEG", "NON_VEG", or "EGGETARIAN".
                - "category": STRICTLY one of "STARTER", "MAIN", "QUICK_BITE", "DESSERT", "BEVERAGE", or "COMBO_PACK".
                - "servingCapacity": Estimated number of people this single portion serves (e.g. 1.5 for biryanis/curries, 1.0 for starters/rolls, 0.5 for desserts, 0.25 for tea/beverages).
                - "spiceLevel": STRICTLY one of "MILD", "MEDIUM", "SPICY", or "EXTRA_SPICY".
                - "isSignature": boolean, true if marked as chef special or popular.

                Return ONLY a raw valid JSON array of objects without markdown formatting or backticks.
                """;

        ObjectMapper mapper = new ObjectMapper();
        Map<String, Object> body = Map.of(
                "contents", List.of(Map.of(
                        "parts", List.of(
                                Map.of("text", prompt),
                                Map.of("inlineData", Map.of(
                                        "mimeType", resolvedMime,
                                        "data", imageBase64
                                ))
                        )
                )),
                "generationConfig", Map.of(
                        "temperature", 0.1,
                        "topP", 0.95
                )
        );

        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + key))
                .timeout(Duration.ofSeconds(45))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        JsonNode root = mapper.readTree(response.body());

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            String apiMsg = root.path("error").path("message").asText("Gemini API returned HTTP " + response.statusCode());
            throw new IllegalStateException(apiMsg);
        }

        String rawText = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
        String cleanJson = rawText.replaceAll("(?i)```json", "").replace("```", "").trim();
        if (cleanJson.isEmpty()) {
            throw new IllegalStateException("Could not detect any food items in this image.");
        }

        List<MenuItemDto> items = mapper.readValue(cleanJson, mapper.getTypeFactory().constructCollectionType(List.class, MenuItemDto.class));
        if (items == null || items.isEmpty()) {
            throw new IllegalStateException("Could not detect any food items in this image.");
        }
        return items;
    }

    public List<MenuItemDto> parseMenuTextWithGemini(String rawMenuText, String overrideApiKey) {
        String key = (overrideApiKey != null && !overrideApiKey.isBlank()) ? overrideApiKey.trim() : geminiApiKey;
        if (key == null || key.isBlank() || rawMenuText == null || rawMenuText.isBlank()) {
            return parseTextToMenuItems(rawMenuText);
        }

        try {
            String prompt = """
                    You are an expert restaurant menu digitizer.
                    Extract ALL dishes, beverages, and prices from the messy menu text below (which may be copied from Swiggy, Zomato, WhatsApp, or a PDF).
                    Ignore UI noise like "ADD", "Customisable", ratings, review counts, and delivery tags.
                    For every dish, return:
                    - "name": Clean dish title
                    - "description": Brief description if present, else short summary
                    - "price": Exact numerical price in INR
                    - "foodType": STRICTLY "VEG", "NON_VEG", or "EGGETARIAN"
                    - "category": STRICTLY "STARTER", "MAIN", "QUICK_BITE", "DESSERT", "BEVERAGE", or "COMBO_PACK"
                    - "servingCapacity": Number of people served (e.g. 1.5 for biryanis/curries, 1.0 for starters/rolls, 0.5 for desserts, 0.25 for beverages)
                    - "spiceLevel": STRICTLY "MILD", "MEDIUM", "SPICY", or "EXTRA_SPICY"
                    - "isSignature": boolean

                    Return ONLY a raw valid JSON array without markdown or backticks.

                    Menu text:
                    """ + rawMenuText;

            ObjectMapper mapper = new ObjectMapper();
            Map<String, Object> body = Map.of(
                    "contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))),
                    "generationConfig", Map.of("temperature", 0.1, "topP", 0.95)
            );

            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + key))
                    .timeout(Duration.ofSeconds(45))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                JsonNode root = mapper.readTree(response.body());
                String rawText = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
                String cleanJson = rawText.replaceAll("(?i)```json", "").replace("```", "").trim();
                if (!cleanJson.isEmpty()) {
                    List<MenuItemDto> aiItems = mapper.readValue(cleanJson, mapper.getTypeFactory().constructCollectionType(List.class, MenuItemDto.class));
                    if (aiItems != null && !aiItems.isEmpty()) {
                        return aiItems;
                    }
                }
            }
        } catch (Exception e) {
            // Fall back to deterministic regex parser
        }
        return parseTextToMenuItems(rawMenuText);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> discoverRestaurantsInArea(String area, Double lat, Double lng, Double radiusKm) throws Exception {
        double radiusM = Math.min(10000.0, Math.max(500.0, (radiusKm != null ? radiusKm : 3.0) * 1000.0));
        ObjectMapper mapper = new ObjectMapper();
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();

        Double centerLat = lat;
        Double centerLng = lng;
        String resolvedArea = (area != null && !area.isBlank()) ? area.trim() : "Gowlidoddi";

        // 0. If user entered "lat, lng" directly in area field, parse it
        if ((centerLat == null || centerLng == null) && resolvedArea.contains(",")) {
            String[] parts = resolvedArea.split(",");
            if (parts.length == 2) {
                try {
                    centerLat = Double.parseDouble(parts[0].trim());
                    centerLng = Double.parseDouble(parts[1].trim());
                    resolvedArea = "Custom Pin";
                } catch (NumberFormatException ignored) {}
            }
        }

        // 1. Check built-in Hyderabad localities & LocationHub DB first (instant, never rate-limited)
        if (centerLat == null || centerLng == null) {
            String lowerArea = resolvedArea.toLowerCase();
            Map<String, double[]> knownAreas = Map.ofEntries(
                    Map.entry("gowlidoddi", new double[]{17.4292, 78.3378}),
                    Map.entry("gowlidoddy", new double[]{17.4292, 78.3378}),
                    Map.entry("gachibowli", new double[]{17.4401, 78.3489}),
                    Map.entry("madhapur", new double[]{17.4483, 78.3915}),
                    Map.entry("hitec", new double[]{17.4435, 78.3772}),
                    Map.entry("kondapur", new double[]{17.4687, 78.3615}),
                    Map.entry("kphb", new double[]{17.4933, 78.3914}),
                    Map.entry("jubilee hills", new double[]{17.4319, 78.4073}),
                    Map.entry("banjara hills", new double[]{17.4156, 78.4357}),
                    Map.entry("financial district", new double[]{17.4195, 78.3435}),
                    Map.entry("nanakramguda", new double[]{17.4168, 78.3490})
            );
            for (Map.Entry<String, double[]> entry : knownAreas.entrySet()) {
                if (lowerArea.contains(entry.getKey()) || entry.getKey().contains(lowerArea)) {
                    centerLat = entry.getValue()[0];
                    centerLng = entry.getValue()[1];
                    break;
                }
            }
        }

        // 2. If still unresolved and Google Places key is set, geocode via Places Text Search
        if ((centerLat == null || centerLng == null) && googlePlacesApiKey != null && !googlePlacesApiKey.isBlank()) {
            try {
                Map<String, Object> textBody = Map.of(
                        "textQuery", resolvedArea + ", Hyderabad, India",
                        "maxResultCount", 1
                );
                HttpRequest textReq = HttpRequest.newBuilder()
                        .uri(URI.create("https://places.googleapis.com/v1/places:searchText"))
                        .timeout(Duration.ofSeconds(15))
                        .header("Content-Type", "application/json")
                        .header("X-Goog-Api-Key", googlePlacesApiKey.trim())
                        .header("X-Goog-FieldMask", "places.location")
                        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(textBody)))
                        .build();
                HttpResponse<String> textRes = client.send(textReq, HttpResponse.BodyHandlers.ofString());
                if (textRes.statusCode() >= 200 && textRes.statusCode() < 300) {
                    JsonNode placesNode = mapper.readTree(textRes.body()).path("places");
                    if (placesNode.isArray() && placesNode.size() > 0) {
                        centerLat = placesNode.get(0).path("location").path("latitude").asDouble();
                        centerLng = placesNode.get(0).path("location").path("longitude").asDouble();
                    }
                }
            } catch (Exception ignored) {}
        }

        // 3. Fallback: OpenStreetMap Nominatim
        if (centerLat == null || centerLng == null) {
            try {
                String query = resolvedArea.toLowerCase().contains("hyderabad")
                        ? resolvedArea
                        : resolvedArea + ", Hyderabad, India";
                HttpRequest geoReq = HttpRequest.newBuilder()
                        .uri(URI.create("https://nominatim.openstreetmap.org/search?format=json&limit=1&q="
                                + java.net.URLEncoder.encode(query, java.nio.charset.StandardCharsets.UTF_8)))
                        .timeout(Duration.ofSeconds(10))
                        .header("User-Agent", "FoodFind-Admin/1.0")
                        .GET()
                        .build();
                HttpResponse<String> geoRes = client.send(geoReq, HttpResponse.BodyHandlers.ofString());
                if (geoRes.statusCode() >= 200 && geoRes.statusCode() < 300) {
                    JsonNode arr = mapper.readTree(geoRes.body());
                    if (arr.isArray() && arr.size() > 0) {
                        centerLat = arr.get(0).path("lat").asDouble();
                        centerLng = arr.get(0).path("lon").asDouble();
                    }
                }
            } catch (Exception ignored) {}
        }

        if (centerLat == null || centerLng == null) {
            throw new IllegalArgumentException("Could not find coordinates for '" + resolvedArea + "'. Enter a Hyderabad area (e.g. Gowlidoddi) or paste 'lat, lng' directly.");
        }

        List<Map<String, Object>> discovered = new ArrayList<>();
        String source;

        if (googlePlacesApiKey != null && !googlePlacesApiKey.isBlank()) {
            source = "GOOGLE_PLACES";
            Map<String, Object> body = Map.of(
                    "includedTypes", List.of("restaurant", "cafe", "meal_takeaway", "bakery"),
                    "maxResultCount", 20,
                    "locationRestriction", Map.of(
                            "circle", Map.of(
                                    "center", Map.of("latitude", centerLat, "longitude", centerLng),
                                    "radius", radiusM
                            )
                    )
            );
            HttpRequest placesReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://places.googleapis.com/v1/places:searchNearby"))
                    .timeout(Duration.ofSeconds(20))
                    .header("Content-Type", "application/json")
                    .header("X-Goog-Api-Key", googlePlacesApiKey.trim())
                    .header("X-Goog-FieldMask", "places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.nationalPhoneNumber,places.regularOpeningHours")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> placesRes = client.send(placesReq, HttpResponse.BodyHandlers.ofString());
            JsonNode root = mapper.readTree(placesRes.body());
            if (placesRes.statusCode() < 200 || placesRes.statusCode() >= 300) {
                throw new IllegalStateException(root.path("error").path("message").asText("Google Places API HTTP " + placesRes.statusCode()));
            }
            for (JsonNode p : root.path("places")) {
                String name = p.path("displayName").path("text").asText("").trim();
                if (name.isEmpty()) continue;
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("name", name);
                item.put("address", p.path("formattedAddress").asText(resolvedArea + ", Hyderabad"));
                item.put("area", resolvedArea);
                item.put("latitude", p.path("location").path("latitude").asDouble(centerLat));
                item.put("longitude", p.path("location").path("longitude").asDouble(centerLng));
                item.put("rating", p.has("rating") ? p.path("rating").asDouble(4.1) : 4.1);
                item.put("reviewCount", p.has("userRatingCount") ? p.path("userRatingCount").asInt(0) : 0);
                item.put("cuisine", p.path("primaryTypeDisplayName").path("text").asText("Restaurant"));
                item.put("phone", p.path("nationalPhoneNumber").asText(""));
                JsonNode weekday = p.path("regularOpeningHours").path("weekdayDescriptions");
                item.put("openingHours", (weekday.isArray() && weekday.size() > 0) ? weekday.get(0).asText("") : "");
                item.put("priceRange", "₹₹");
                discovered.add(item);
            }
        } else {
            source = "OPENSTREETMAP";
            String overpassQuery = String.format(Locale.US,
                    "[out:json][timeout:20];(node[\"amenity\"~\"restaurant|cafe|fast_food\"](around:%.0f,%.6f,%.6f);way[\"amenity\"~\"restaurant|cafe|fast_food\"](around:%.0f,%.6f,%.6f););out center 30;",
                    radiusM, centerLat, centerLng, radiusM, centerLat, centerLng);
            HttpRequest osmReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://overpass-api.de/api/interpreter"))
                    .timeout(Duration.ofSeconds(25))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString("data=" + java.net.URLEncoder.encode(overpassQuery, java.nio.charset.StandardCharsets.UTF_8)))
                    .build();
            HttpResponse<String> osmRes = client.send(osmReq, HttpResponse.BodyHandlers.ofString());
            if (osmRes.statusCode() < 200 || osmRes.statusCode() >= 300) {
                throw new IllegalStateException("OpenStreetMap Overpass returned HTTP " + osmRes.statusCode());
            }
            JsonNode elements = mapper.readTree(osmRes.body()).path("elements");
            for (JsonNode el : elements) {
                JsonNode tags = el.path("tags");
                String name = tags.path("name").asText("").trim();
                if (name.isEmpty()) continue;
                double elLat = el.has("lat") ? el.path("lat").asDouble() : el.path("center").path("lat").asDouble(centerLat);
                double elLng = el.has("lon") ? el.path("lon").asDouble() : el.path("center").path("lon").asDouble(centerLng);
                String street = tags.path("addr:street").asText("");
                String city = tags.path("addr:city").asText("Hyderabad");
                String addr = street.isEmpty() ? resolvedArea + ", " + city : street + ", " + resolvedArea;

                Map<String, Object> item = new LinkedHashMap<>();
                item.put("name", name);
                item.put("address", addr);
                item.put("area", resolvedArea);
                item.put("latitude", elLat);
                item.put("longitude", elLng);
                item.put("rating", 4.1);
                item.put("reviewCount", 0);
                item.put("cuisine", tags.path("cuisine").asText(tags.path("amenity").asText("Restaurant")).replace(";", ", "));
                item.put("phone", tags.path("phone").asText(""));
                item.put("openingHours", tags.path("opening_hours").asText(""));
                item.put("priceRange", "₹₹");
                discovered.add(item);
            }
        }

        // Mark duplicates against existing DB restaurants
        List<Restaurant> existing = restaurantRepository.findAll();
        for (Map<String, Object> item : discovered) {
            String candName = String.valueOf(item.get("name")).trim().toLowerCase();
            double cLat = ((Number) item.get("latitude")).doubleValue();
            double cLng = ((Number) item.get("longitude")).doubleValue();
            boolean exists = existing.stream().anyMatch(r -> {
                String rName = r.getName() != null ? r.getName().trim().toLowerCase() : "";
                boolean nameMatch = rName.equals(candName) || (rName.length() > 4 && (rName.contains(candName) || candName.contains(rName)));
                double dLat = Math.abs((r.getLatitude() != null ? r.getLatitude() : 0) - cLat);
                double dLng = Math.abs((r.getLongitude() != null ? r.getLongitude() : 0) - cLng);
                return nameMatch && dLat < 0.01 && dLng < 0.01;
            });
            item.put("alreadyExists", exists);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("source", source);
        result.put("area", resolvedArea);
        result.put("latitude", centerLat);
        result.put("longitude", centerLng);
        result.put("count", discovered.size());
        result.put("places", discovered);
        return result;
    }

    @Transactional
    public List<RestaurantDto> createRestaurantsBulk(List<RestaurantDto> dtos) {
        if (dtos == null || dtos.isEmpty()) return Collections.emptyList();
        List<Restaurant> toSave = new ArrayList<>();
        for (RestaurantDto dto : dtos) {
            if (dto.getName() == null || dto.getName().trim().isEmpty()) continue;
            Restaurant r = new Restaurant();
            updateRestaurantFields(r, dto);
            toSave.add(r);
        }
        return restaurantRepository.saveAll(toSave).stream()
                .map(this::mapRestaurantToDto)
                .collect(Collectors.toList());
    }
}
