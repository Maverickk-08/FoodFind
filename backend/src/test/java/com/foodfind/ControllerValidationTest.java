package com.foodfind;

import com.foodfind.controller.AdminController;
import com.foodfind.controller.RecommendationController;
import com.foodfind.dto.AdminLoginResponse;
import com.foodfind.dto.MenuItemDto;
import com.foodfind.dto.RestaurantDto;
import com.foodfind.model.FoodType;
import com.foodfind.model.ItemCategory;
import com.foodfind.model.SpiceLevel;
import com.foodfind.service.AdminService;
import com.foodfind.service.RecommendationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

import java.util.Collections;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

public class ControllerValidationTest {

    private AdminService adminService;
    private RecommendationService recommendationService;
    private MockMvc mockMvc;

    @BeforeEach
    public void setup() {
        adminService = Mockito.mock(AdminService.class);
        recommendationService = Mockito.mock(RecommendationService.class);

        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();

        mockMvc = MockMvcBuilders
                .standaloneSetup(
                        new AdminController(adminService),
                        new RecommendationController(recommendationService)
                )
                .setValidator(validator)
                .build();
    }

    @Test
    public void testAdminEndpointsRequireValidToken() throws Exception {
        when(adminService.isValidToken("bad-token")).thenReturn(false);

        mockMvc.perform(get("/api/admin/restaurants").header("X-Admin-Token", "bad-token"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/admin/restaurants")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"No Token\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    public void testAdminCreateRestaurantAndAddDishWithValidToken() throws Exception {
        when(adminService.authenticate(any())).thenReturn(
                new AdminLoginResponse(true, "valid-token", "admin", "ok")
        );
        when(adminService.isValidToken("valid-token")).thenReturn(true);

        RestaurantDto createdRest = new RestaurantDto();
        createdRest.setId(5L);
        createdRest.setName("Mandi 36");
        createdRest.setLatitude(17.4483);
        createdRest.setLongitude(78.3915);
        when(adminService.createRestaurant(any())).thenReturn(createdRest);

        MenuItemDto createdDish = new MenuItemDto(
                55L, "Egg Biryani", "Spiced egg biryani", 240.0,
                FoodType.EGGETARIAN, ItemCategory.MAIN, SpiceLevel.SPICY,
                1.5, true, false, "Egg", ""
        );
        when(adminService.addMenuItem(eq(5L), any())).thenReturn(Optional.of(createdDish));

        mockMvc.perform(post("/api/admin/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"testadmin\",\"password\":\"test-pass-only\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").value("valid-token"));

        mockMvc.perform(post("/api/admin/restaurants")
                        .header("X-Admin-Token", "valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Mandi 36\",\"cuisine\":\"Arabian\",\"address\":\"Madhapur\",\"latitude\":17.4483,\"longitude\":78.3915}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.latitude").value(17.4483))
                .andExpect(jsonPath("$.longitude").value(78.3915));

        mockMvc.perform(post("/api/admin/restaurants/5/menu")
                        .header("X-Admin-Token", "valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Egg Biryani\",\"price\":240,\"foodType\":\"EGGETARIAN\",\"category\":\"MAIN\",\"spiceLevel\":\"SPICY\",\"servingCapacity\":1.5}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.price").value(240.0))
                .andExpect(jsonPath("$.foodType").value("EGGETARIAN"));
    }

    @Test
    public void testRecommendationRequestRejectsInvalidBudgetAndPeople() throws Exception {
        // Budget < 50 must trigger 400 Bad Request
        mockMvc.perform(post("/api/recommendations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"people\":3,\"budget\":20,\"latitude\":17.4933,\"longitude\":78.3914}"))
                .andExpect(status().isBadRequest());

        // People < 1 must trigger 400 Bad Request
        mockMvc.perform(post("/api/recommendations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"people\":0,\"budget\":500,\"latitude\":17.4933,\"longitude\":78.3914}"))
                .andExpect(status().isBadRequest());

        // Valid request succeeds
        when(recommendationService.getRecommendations(any())).thenReturn(Collections.emptyList());
        mockMvc.perform(post("/api/recommendations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"people\":3,\"budget\":800,\"latitude\":17.4933,\"longitude\":78.3914}"))
                .andExpect(status().isOk());
    }
}
