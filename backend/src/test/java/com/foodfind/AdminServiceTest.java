package com.foodfind;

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
import com.foodfind.service.AdminService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

public class AdminServiceTest {

    private RestaurantRepository restaurantRepository;
    private MenuItemRepository menuItemRepository;
    private AdminService adminService;

    @BeforeEach
    public void setup() {
        restaurantRepository = Mockito.mock(RestaurantRepository.class);
        menuItemRepository = Mockito.mock(MenuItemRepository.class);
        adminService = new AdminService(restaurantRepository, menuItemRepository);
        ReflectionTestUtils.setField(adminService, "adminUsername", "testadmin");
        ReflectionTestUtils.setField(adminService, "adminPasswordRaw", "test-pass-only");
        ReflectionTestUtils.invokeMethod(adminService, "initPasswordHash");
    }

    @Test
    public void testStartupFailsWhenCredentialsAreBlank() {
        AdminService unconfigured = new AdminService(restaurantRepository, menuItemRepository);
        ReflectionTestUtils.setField(unconfigured, "adminUsername", " ");
        ReflectionTestUtils.setField(unconfigured, "adminPasswordRaw", "");
        assertThrows(IllegalStateException.class, () ->
                ReflectionTestUtils.invokeMethod(unconfigured, "initPasswordHash")
        );
    }

    @Test
    public void testAdminLoginVerifyAndLogout() {
        AdminLoginResponse bad = adminService.authenticate(new AdminLoginRequest("testadmin", "wrong"));
        assertFalse(bad.isSuccess());
        assertNull(bad.getToken());

        AdminLoginResponse ok = adminService.authenticate(new AdminLoginRequest("testadmin", "test-pass-only"));
        assertTrue(ok.isSuccess());
        assertNotNull(ok.getToken());
        assertTrue(adminService.isValidToken(ok.getToken()));
        assertTrue(adminService.isValidToken("Bearer " + ok.getToken()));

        assertTrue(adminService.logout(ok.getToken()));
        assertFalse(adminService.isValidToken(ok.getToken()));
    }

    @Test
    public void testCreateRestaurantPreservesLatitudeAndLongitude() {
        when(restaurantRepository.save(any(Restaurant.class))).thenAnswer(inv -> {
            Restaurant r = inv.getArgument(0);
            r.setId(10L);
            return r;
        });

        RestaurantDto input = new RestaurantDto();
        input.setName("Coastal Spice");
        input.setCuisine("Andhra, Seafood");
        input.setAddress("Beach Road");
        input.setArea("Siripuram");
        input.setLatitude(17.7214);
        input.setLongitude(83.3156);
        input.setRating(4.6);

        RestaurantDto created = adminService.createRestaurant(input);
        assertEquals(10L, created.getId());
        assertEquals(17.7214, created.getLatitude(), 0.0001);
        assertEquals(83.3156, created.getLongitude(), 0.0001);
        assertEquals(4.6, created.getRating(), 0.01);
    }

    @Test
    public void testAddMenuItemAndBulkImport() {
        Restaurant rest = new Restaurant();
        rest.setId(1L);
        rest.setName("Spice Villa");

        when(restaurantRepository.findById(1L)).thenReturn(Optional.of(rest));
        when(menuItemRepository.save(any(MenuItem.class))).thenAnswer(inv -> {
            MenuItem item = inv.getArgument(0);
            item.setId(100L);
            return item;
        });
        when(menuItemRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        MenuItemDto single = new MenuItemDto(
                null, "Egg Masala", "Spiced egg curry", 180.0,
                FoodType.EGGETARIAN, ItemCategory.MAIN, SpiceLevel.SPICY,
                1.0, false, false, "Egg", ""
        );
        Optional<MenuItemDto> saved = adminService.addMenuItem(1L, single);
        assertTrue(saved.isPresent());
        assertEquals(180.0, saved.get().getPrice());
        assertEquals(FoodType.EGGETARIAN, saved.get().getFoodType());

        MenuItemDto blank = new MenuItemDto();
        blank.setName("   ");
        blank.setPrice(50.0);

        MenuItemDto validBulk = new MenuItemDto(
                null, "Paneer 65", "Crispy paneer", 210.0,
                FoodType.VEG, ItemCategory.STARTER, SpiceLevel.SPICY,
                0.75, true, false, "Starter", ""
        );

        List<MenuItemDto> bulkSaved = adminService.addMenuItemsBulk(1L, List.of(blank, validBulk));
        assertEquals(1, bulkSaved.size());
        assertEquals("Paneer 65", bulkSaved.get(0).getName());
        assertEquals(0.75, bulkSaved.get(0).getServingCapacity());
    }

    @Test
    public void testSmartTextPasteParsing() {
        String pasted = """
                Chicken Dum Biryani - 280
                Paneer Butter Masala Rs. 220
                Egg Fried Rice 160
                Irani Chai ₹30
                https://swiggy.com/ignored-link
                Invalid Free Item 5
                """;

        List<MenuItemDto> parsed = adminService.parseTextToMenuItems(pasted);
        assertEquals(4, parsed.size());

        assertEquals("Chicken Dum Biryani", parsed.get(0).getName());
        assertEquals(280.0, parsed.get(0).getPrice());
        assertEquals(FoodType.NON_VEG, parsed.get(0).getFoodType());
        assertEquals(ItemCategory.MAIN, parsed.get(0).getCategory());

        assertEquals("Paneer Butter Masala", parsed.get(1).getName());
        assertEquals(FoodType.VEG, parsed.get(1).getFoodType());

        assertEquals("Egg Fried Rice", parsed.get(2).getName());
        assertEquals(FoodType.EGGETARIAN, parsed.get(2).getFoodType());

        assertEquals("Irani Chai", parsed.get(3).getName());
        assertEquals(30.0, parsed.get(3).getPrice());
        assertEquals(ItemCategory.BEVERAGE, parsed.get(3).getCategory());
    }
}
